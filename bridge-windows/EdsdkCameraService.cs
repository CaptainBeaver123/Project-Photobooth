using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace PhotoboothAndra.CanonBridge;

public enum CameraConnectionState
{
    DISCONNECTED,
    INITIALIZING,
    CONNECTING,
    CONNECTED,
    LIVE_VIEW_STARTING,
    LIVE_VIEW_ACTIVE,
    CAPTURING,
    IMAGE_TRANSFERRING,
    ERROR
}

public record DslrCaptureRecord(
    string CaptureId,
    string Status,
    string? FilePath,
    string? FileName,
    long? FileSize,
    string? Error,
    DateTimeOffset CreatedAt
);

public record DslrCameraSettings(
    uint? Iso,
    uint? ShutterSpeed,
    uint? Aperture,
    uint? ExposureCompensation,
    uint? WhiteBalance,
    uint? ImageQuality
);

public sealed class EdsdkCameraService : IDisposable
{
    private readonly ILogger<EdsdkCameraService> _logger;
    private readonly IConfiguration _config;
    private readonly string _saveDir;
    private readonly int _targetFps;
    private readonly int _captureTimeoutMs;

    private Thread? _staThread;
    private volatile bool _running = true;
    private readonly ConcurrentQueue<Action> _staQueue = new();

    private IntPtr _cameraRef = IntPtr.Zero;
    private bool _sdkInitialized;
    private bool _sessionOpen;
    private bool _liveViewEnabled;
    private bool _liveViewInterrupted;

    private EdsdkNative.EdsObjectEventHandler? _objectHandler;
    private EdsdkNative.EdsStateEventHandler? _stateHandler;

    private string? _activeCaptureId;
    private TaskCompletionSource<DslrCaptureRecord>? _activeCaptureTcs;

    private readonly ConcurrentDictionary<string, DslrCaptureRecord> _captures = new();

    public CameraConnectionState State { get; private set; } = CameraConnectionState.DISCONNECTED;
    public string CameraModel { get; private set; } = "Canon EOS 7D";
    public string PortName { get; private set; } = "";
    public string? LastError { get; private set; }
    public string? LastCaptureId { get; private set; }
    public DateTimeOffset? LastCaptureAt { get; private set; }
    public double MeasuredFps { get; private set; }
    public long EvfFrameCount { get; private set; }
    public string? LastEvfError { get; private set; }

    private volatile bool _resetFpsWindow;
    private bool _diagFrameSaved;
    private DateTime _lastEvfLogUtc = DateTime.MinValue;

    public event Action<string, object?>? OnEvent;
    public event Action<byte[]>? OnLiveViewFrame;

    public EdsdkCameraService(ILogger<EdsdkCameraService> logger, IConfiguration config)
    {
        _logger = logger;
        _config = config;
        _saveDir = Path.GetFullPath(config["Bridge:SaveDirectory"] ?? "captures");
        Directory.CreateDirectory(_saveDir);
        _targetFps = Math.Clamp(config.GetValue("Bridge:TargetLiveViewFps", 24), 5, 30);
        _captureTimeoutMs = config.GetValue("Bridge:CaptureTimeoutMs", 15000);

        StartStaLoop();
    }

    private void StartStaLoop()
    {
        _staThread = new Thread(() =>
        {
            var lastEvfTime = DateTime.UtcNow;
            var frameIntervalMs = 1000 / _targetFps;
            var fpsCounter = 0;
            var fpsWindowStart = DateTime.UtcNow;

            while (_running)
            {
                while (_staQueue.TryDequeue(out var work))
                {
                    try { work(); }
                    catch (Exception ex)
                    {
                        LastError = ex.Message;
                        _logger.LogError(ex, "STA work failed");
                    }
                }

                if (_sdkInitialized)
                {
                    EdsdkNative.EdsGetEvent();
                }

                if (_resetFpsWindow)
                {
                    _resetFpsWindow = false;
                    fpsCounter = 0;
                    fpsWindowStart = DateTime.UtcNow;
                }

                if (_sessionOpen && _liveViewEnabled &&
                    (State == CameraConnectionState.LIVE_VIEW_ACTIVE ||
                     State == CameraConnectionState.LIVE_VIEW_STARTING))
                {
                    var now = DateTime.UtcNow;
                    if ((now - lastEvfTime).TotalMilliseconds >= frameIntervalMs)
                    {
                        lastEvfTime = now;
                        if (TryDownloadEvfFrame(out var frameBytes))
                        {
                            EvfFrameCount++;
                            LastEvfError = null;
                            if (!_diagFrameSaved)
                            {
                                _diagFrameSaved = true;
                                try { File.WriteAllBytes(Path.Combine(_saveDir, "diag_evf.jpg"), frameBytes); }
                                catch { /* ignore */ }
                            }
                            if (_liveViewInterrupted)
                            {
                                _liveViewInterrupted = false;
                                Emit("liveview.resumed", new { timestamp = DateTimeOffset.UtcNow });
                            }
                            if (State != CameraConnectionState.LIVE_VIEW_ACTIVE)
                            {
                                SetState(CameraConnectionState.LIVE_VIEW_ACTIVE);
                                Emit("liveview.started", new { fps = MeasuredFps });
                            }
                            OnLiveViewFrame?.Invoke(frameBytes);

                            fpsCounter++;
                            var elapsedSec = (now - fpsWindowStart).TotalSeconds;
                            if (elapsedSec >= 1.0)
                            {
                                MeasuredFps = Math.Round(fpsCounter / elapsedSec, 1);
                                fpsCounter = 0;
                                fpsWindowStart = now;
                            }
                        }
                    }
                }

                Thread.Sleep(4);
            }
        });
        _staThread.SetApartmentState(ApartmentState.STA);
        _staThread.IsBackground = true;
        _staThread.Start();
    }

    private Task<T> RunOnStaAsync<T>(Func<T> func)
    {
        var tcs = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        _staQueue.Enqueue(() =>
        {
            try { tcs.SetResult(func()); }
            catch (Exception ex) { tcs.SetException(ex); }
        });
        return tcs.Task;
    }

    private void SetState(CameraConnectionState next)
    {
        State = next;
        Emit("camera.status", GetStatusSnapshot());
    }

    private void Emit(string eventName, object? payload) => OnEvent?.Invoke(eventName, payload);

    public object GetStatusSnapshot() => new
    {
        state = State.ToString(),
        cameraModel = CameraModel,
        portName = PortName,
        connected = _sessionOpen,
        liveViewActive = _liveViewEnabled && State == CameraConnectionState.LIVE_VIEW_ACTIVE,
        measuredFps = MeasuredFps,
        evfFrameCount = EvfFrameCount,
        lastEvfError = LastEvfError,
        lastCaptureId = LastCaptureId,
        lastCaptureAt = LastCaptureAt,
        lastError = LastError
    };

    public Task<object> ConnectAsync() => RunOnStaAsync(() =>
    {
        if (_sessionOpen && _cameraRef != IntPtr.Zero)
        {
            return GetStatusSnapshot();
        }

        LastError = null;
        SetState(CameraConnectionState.INITIALIZING);

        if (!_sdkInitialized)
        {
            var err = EdsdkNative.EdsInitializeSDK();
            if (err != EdsdkNative.EDS_ERR_OK)
            {
                LastError = $"EdsInitializeSDK failed (0x{err:X8}). Ensure EDSDK.dll is in libs/.";
                SetState(CameraConnectionState.ERROR);
                Emit("camera.error", new { message = LastError });
                throw new InvalidOperationException(LastError);
            }
            _sdkInitialized = true;
        }

        SetState(CameraConnectionState.CONNECTING);
        var listErr = EdsdkNative.EdsGetCameraList(out var listRef);
        if (listErr != EdsdkNative.EDS_ERR_OK)
        {
            LastError = $"EdsGetCameraList failed (0x{listErr:X8}).";
            SetState(CameraConnectionState.ERROR);
            throw new InvalidOperationException(LastError);
        }

        try
        {
            EdsdkNative.EdsGetChildCount(listRef, out int count);
            if (count == 0)
            {
                LastError = "No Canon DSLR detected via USB. Power on EOS 7D and close EOS Utility.";
                SetState(CameraConnectionState.DISCONNECTED);
                throw new InvalidOperationException(LastError);
            }

            EdsdkNative.EdsGetChildAtIndex(listRef, 0, out _cameraRef);
            EdsdkNative.EdsGetDeviceInfo(_cameraRef, out var info);
            CameraModel = string.IsNullOrWhiteSpace(info.szDeviceDescription) ? "Canon EOS 7D" : info.szDeviceDescription;
            PortName = info.szPortName ?? "";

            var openErr = EdsdkNative.EdsOpenSession(_cameraRef);
            if (openErr != EdsdkNative.EDS_ERR_OK)
            {
                // Attempt to clear a stale session once before failing
                EdsdkNative.EdsCloseSession(_cameraRef);
                Thread.Sleep(150);
                openErr = EdsdkNative.EdsOpenSession(_cameraRef);
            }

            if (openErr != EdsdkNative.EDS_ERR_OK)
            {
                EdsdkNative.EdsRelease(_cameraRef);
                _cameraRef = IntPtr.Zero;
                LastError = $"EdsOpenSession failed (0x{openErr:X8}). Close EOS Utility / Windows Photos, power-cycle the EOS 7D, and reconnect.";
                SetState(CameraConnectionState.ERROR);
                throw new InvalidOperationException(LastError);
            }

            _sessionOpen = true;

            _objectHandler = HandleObjectEvent;
            _stateHandler = HandleStateEvent;
            EdsdkNative.EdsSetObjectEventHandler(_cameraRef, EdsdkNative.kEdsObjectEvent_All, _objectHandler, IntPtr.Zero);
            EdsdkNative.EdsSetCameraStateEventHandler(_cameraRef, EdsdkNative.kEdsStateEvent_All, _stateHandler, IntPtr.Zero);

            // Direct captured images to Host PC memory/disk
            uint saveTo = EdsdkNative.kEdsSaveTo_Host;
            EdsdkNative.EdsSetPropertyData(_cameraRef, EdsdkNative.kEdsPropID_SaveTo, 0, sizeof(uint), ref saveTo);

            var cap = new EdsdkNative.EdsCapacity
            {
                numberOfFreeClusters = 0x7FFFFFFF,
                bytesPerSector = 0x1000,
                reset = 1
            };
            EdsdkNative.EdsSetCapacity(_cameraRef, cap);

            SetState(CameraConnectionState.CONNECTED);
            Emit("camera.connected", GetStatusSnapshot());
            return GetStatusSnapshot();
        }
        finally
        {
            EdsdkNative.EdsRelease(listRef);
        }
    });

    public Task<object> DisconnectAsync() => RunOnStaAsync(() =>
    {
        StopLiveViewInternal();
        if (_sessionOpen && _cameraRef != IntPtr.Zero)
        {
            EdsdkNative.EdsCloseSession(_cameraRef);
            EdsdkNative.EdsRelease(_cameraRef);
            _cameraRef = IntPtr.Zero;
            _sessionOpen = false;
        }
        if (_sdkInitialized)
        {
            EdsdkNative.EdsTerminateSDK();
            _sdkInitialized = false;
        }
        MeasuredFps = 0;
        SetState(CameraConnectionState.DISCONNECTED);
        Emit("camera.disconnected", new { timestamp = DateTimeOffset.UtcNow });
        return GetStatusSnapshot();
    });

    public Task<object> StartLiveViewAsync() => RunOnStaAsync(() =>
    {
        EnsureConnected();
        SetState(CameraConnectionState.LIVE_VIEW_STARTING);
        _resetFpsWindow = true;
        _diagFrameSaved = false;
        EvfFrameCount = 0;
        LastEvfError = null;

        uint evfMode = 1;
        var modeErr = EdsdkNative.EdsSetPropertyData(_cameraRef, EdsdkNative.kEdsPropID_Evf_Mode, 0, sizeof(uint), ref evfMode);
        if (modeErr != EdsdkNative.EDS_ERR_OK)
        {
            _logger.LogWarning("EdsSetPropertyData(Evf_Mode) returned 0x{Err:X8}", modeErr);
        }
        uint device = EdsdkNative.kEdsEvfOutputDevice_PC;
        var err = EdsdkNative.EdsSetPropertyData(_cameraRef, EdsdkNative.kEdsPropID_Evf_OutputDevice, 0, sizeof(uint), ref device);
        if (err != EdsdkNative.EDS_ERR_OK)
        {
            LastError = $"Failed to start Live View (0x{err:X8}).";
            SetState(CameraConnectionState.ERROR);
            throw new InvalidOperationException(LastError);
        }
        _liveViewEnabled = true;
        return GetStatusSnapshot();
    });

    public Task<object> StopLiveViewAsync() => RunOnStaAsync(() =>
    {
        StopLiveViewInternal();
        if (_sessionOpen) SetState(CameraConnectionState.CONNECTED);
        return GetStatusSnapshot();
    });

    private void StopLiveViewInternal()
    {
        if (_sessionOpen && _cameraRef != IntPtr.Zero && _liveViewEnabled)
        {
            uint device = EdsdkNative.kEdsEvfOutputDevice_TFT;
            EdsdkNative.EdsSetPropertyData(_cameraRef, EdsdkNative.kEdsPropID_Evf_OutputDevice, 0, sizeof(uint), ref device);
        }
        _liveViewEnabled = false;
        MeasuredFps = 0;
    }

    private void LogEvfFailure(string msg)
    {
        LastEvfError = msg;
        var now = DateTime.UtcNow;
        if ((now - _lastEvfLogUtc).TotalSeconds >= 2)
        {
            _lastEvfLogUtc = now;
            _logger.LogWarning("LiveView EVF: {Msg}", msg);
        }
    }

    private bool TryDownloadEvfFrame(out byte[] jpegBytes)
    {
        jpegBytes = Array.Empty<byte>();
        IntPtr stream = IntPtr.Zero;
        IntPtr evfRef = IntPtr.Zero;

        try
        {
            var sErr = EdsdkNative.EdsCreateMemoryStream(0, out stream);
            if (sErr != EdsdkNative.EDS_ERR_OK)
            {
                LogEvfFailure($"EdsCreateMemoryStream failed (0x{sErr:X8})");
                return false;
            }
            var rErr = EdsdkNative.EdsCreateEvfImageRef(stream, out evfRef);
            if (rErr != EdsdkNative.EDS_ERR_OK)
            {
                LogEvfFailure($"EdsCreateEvfImageRef failed (0x{rErr:X8})");
                return false;
            }

            var err = EdsdkNative.EdsDownloadEvfImage(_cameraRef, evfRef);
            if (err == EdsdkNative.EDS_ERR_OBJECT_NOTREADY)
            {
                LogEvfFailure("EDS_ERR_OBJECT_NOTREADY (0x0000A102)");
                return false;
            }
            if (err != EdsdkNative.EDS_ERR_OK)
            {
                LogEvfFailure($"EdsDownloadEvfImage failed (0x{err:X8})");
                return false;
            }

            var lenErr = EdsdkNative.EdsGetLength(stream, out ulong len);
            if (lenErr != EdsdkNative.EDS_ERR_OK || len == 0)
            {
                LogEvfFailure($"EdsGetLength empty/err (0x{lenErr:X8}, len={len})");
                return false;
            }

            EdsdkNative.EdsGetPointer(stream, out IntPtr ptr);
            jpegBytes = new byte[len];
            Marshal.Copy(ptr, jpegBytes, 0, (int)len);
            return true;
        }
        finally
        {
            if (evfRef != IntPtr.Zero) EdsdkNative.EdsRelease(evfRef);
            if (stream != IntPtr.Zero) EdsdkNative.EdsRelease(stream);
        }
    }

    public async Task<DslrCaptureRecord> CapturePhotoAsync()
    {
        if (!_sessionOpen || _cameraRef == IntPtr.Zero)
        {
            throw new InvalidOperationException("Canon EOS 7D is not connected.");
        }
        if (_activeCaptureTcs != null)
        {
            throw new InvalidOperationException("A DSLR capture is already in progress.");
        }

        var captureId = $"cap_{DateTimeOffset.UtcNow:yyyyMMddHHmmss}_{Guid.NewGuid().ToString("N")[..6]}";
        var tcs = new TaskCompletionSource<DslrCaptureRecord>(TaskCreationOptions.RunContinuationsAsynchronously);
        _activeCaptureId = captureId;
        _activeCaptureTcs = tcs;

        var pending = new DslrCaptureRecord(captureId, "capturing", null, null, null, null, DateTimeOffset.UtcNow);
        _captures[captureId] = pending;

        await RunOnStaAsync(() =>
        {
            SetState(CameraConnectionState.CAPTURING);
            _liveViewInterrupted = true;
            Emit("capture.started", new { captureId });
            Emit("liveview.interrupted", new { captureId });

            var err = EdsdkNative.EdsSendCommand(_cameraRef, EdsdkNative.kEdsCameraCommand_TakePicture, 0);
            if (err != EdsdkNative.EDS_ERR_OK)
            {
                LastError = $"Shutter command failed (0x{err:X8}). Check AF lock, exposure, or flash recycle.";
                var failed = pending with { Status = "failed", Error = LastError };
                _captures[captureId] = failed;
                _activeCaptureTcs?.TrySetException(new InvalidOperationException(LastError));
                _activeCaptureTcs = null;
                _activeCaptureId = null;
                Emit("capture.failed", new { captureId, error = LastError });
                SetState(_liveViewEnabled ? CameraConnectionState.LIVE_VIEW_ACTIVE : CameraConnectionState.CONNECTED);
            }
            return true;
        });

        using var cts = new CancellationTokenSource(_captureTimeoutMs);
        cts.Token.Register(() =>
        {
            if (_activeCaptureTcs == tcs && !tcs.Task.IsCompleted)
            {
                _activeCaptureTcs = null;
                _activeCaptureId = null;
                var timeoutRec = pending with { Status = "failed", Error = "Image transfer timed out." };
                _captures[captureId] = timeoutRec;
                Emit("capture.failed", new { captureId, error = timeoutRec.Error });
                tcs.TrySetException(new TimeoutException(timeoutRec.Error));
            }
        });

        return await tcs.Task;
    }

    private uint HandleObjectEvent(uint inEvent, IntPtr inRef, IntPtr inContext)
    {
        if (inEvent == EdsdkNative.kEdsObjectEvent_DirItemRequestTransfer && inRef != IntPtr.Zero)
        {
            var captureId = _activeCaptureId ?? $"cap_{DateTimeOffset.UtcNow:yyyyMMddHHmmss}";
            try
            {
                SetState(CameraConnectionState.IMAGE_TRANSFERRING);
                EdsdkNative.EdsGetDirectoryItemInfo(inRef, out var itemInfo);
                EdsdkNative.EdsCreateMemoryStream(itemInfo.size, out var memStream);
                try
                {
                    EdsdkNative.EdsDownload(inRef, itemInfo.size, memStream);
                    EdsdkNative.EdsDownloadComplete(inRef);
                    EdsdkNative.EdsGetLength(memStream, out ulong len);
                    EdsdkNative.EdsGetPointer(memStream, out IntPtr ptr);

                    var bytes = new byte[len];
                    Marshal.Copy(ptr, bytes, 0, (int)len);

                    var ext = Path.GetExtension(itemInfo.szFileName);
                    if (string.IsNullOrWhiteSpace(ext)) ext = ".jpg";
                    var fileName = $"{captureId}{ext}";
                    var filePath = Path.Combine(_saveDir, fileName);
                    File.WriteAllBytes(filePath, bytes);

                    var completed = new DslrCaptureRecord(
                        captureId, "completed", filePath, fileName, bytes.Length, null, DateTimeOffset.UtcNow);
                    _captures[captureId] = completed;
                    LastCaptureId = captureId;
                    LastCaptureAt = completed.CreatedAt;

                    Emit("image.received", new { captureId, fileName, fileSize = bytes.Length });
                    Emit("capture.completed", completed);
                    _activeCaptureTcs?.TrySetResult(completed);
                }
                finally
                {
                    EdsdkNative.EdsRelease(memStream);
                }
            }
            catch (Exception ex)
            {
                LastError = ex.Message;
                Emit("capture.failed", new { captureId, error = ex.Message });
                _activeCaptureTcs?.TrySetException(ex);
            }
            finally
            {
                _activeCaptureTcs = null;
                _activeCaptureId = null;
                EdsdkNative.EdsRelease(inRef);
                SetState(_liveViewEnabled ? CameraConnectionState.LIVE_VIEW_ACTIVE : CameraConnectionState.CONNECTED);
            }
        }
        else if (inRef != IntPtr.Zero)
        {
            EdsdkNative.EdsRelease(inRef);
        }
        return EdsdkNative.EDS_ERR_OK;
    }

    private uint HandleStateEvent(uint inEvent, uint inParameter, IntPtr inContext)
    {
        if (inEvent == EdsdkNative.kEdsStateEvent_Shutdown)
        {
            _sessionOpen = false;
            _liveViewEnabled = false;
            _cameraRef = IntPtr.Zero;
            LastError = "Camera disconnected or powered off.";
            SetState(CameraConnectionState.DISCONNECTED);
            Emit("camera.disconnected", new { reason = LastError });
        }
        return EdsdkNative.EDS_ERR_OK;
    }

    public DslrCaptureRecord? GetCapture(string captureId) =>
        _captures.TryGetValue(captureId, out var rec) ? rec : null;

    public Task<DslrCameraSettings> GetSettingsAsync() => RunOnStaAsync(() =>
    {
        EnsureConnected();
        uint ReadProp(uint id) =>
            EdsdkNative.EdsGetPropertyData(_cameraRef, id, 0, sizeof(uint), out var val) == EdsdkNative.EDS_ERR_OK ? val : 0;

        return new DslrCameraSettings(
            ReadProp(EdsdkNative.kEdsPropID_ISOSpeed),
            ReadProp(EdsdkNative.kEdsPropID_Tv),
            ReadProp(EdsdkNative.kEdsPropID_Av),
            ReadProp(EdsdkNative.kEdsPropID_ExposureCompensation),
            ReadProp(EdsdkNative.kEdsPropID_WhiteBalance),
            ReadProp(EdsdkNative.kEdsPropID_ImageQuality)
        );
    });

    public Task<DslrCameraSettings> UpdateSettingsAsync(DslrCameraSettings next) => RunOnStaAsync(() =>
    {
        EnsureConnected();
        void WriteProp(uint id, uint? val)
        {
            if (!val.HasValue) return;
            uint v = val.Value;
            EdsdkNative.EdsSetPropertyData(_cameraRef, id, 0, sizeof(uint), ref v);
        }

        WriteProp(EdsdkNative.kEdsPropID_ISOSpeed, next.Iso);
        WriteProp(EdsdkNative.kEdsPropID_Tv, next.ShutterSpeed);
        WriteProp(EdsdkNative.kEdsPropID_Av, next.Aperture);
        WriteProp(EdsdkNative.kEdsPropID_ExposureCompensation, next.ExposureCompensation);
        WriteProp(EdsdkNative.kEdsPropID_WhiteBalance, next.WhiteBalance);
        WriteProp(EdsdkNative.kEdsPropID_ImageQuality, next.ImageQuality);

        return new DslrCameraSettings(
            next.Iso, next.ShutterSpeed, next.Aperture,
            next.ExposureCompensation, next.WhiteBalance, next.ImageQuality
        );
    });

    private void EnsureConnected()
    {
        if (!_sessionOpen || _cameraRef == IntPtr.Zero)
            throw new InvalidOperationException("Canon EOS 7D is not connected.");
    }

    public void Dispose()
    {
        _running = false;
        try { DisconnectAsync().Wait(2000); } catch { }
    }
}
