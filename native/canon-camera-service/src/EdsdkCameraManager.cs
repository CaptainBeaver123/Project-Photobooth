using System.Collections.Concurrent;
using System.Runtime.InteropServices;

namespace PhotoboothAndra.CanonService;

public record CameraDeviceInfo(string DeviceId, string Model, string PortName);
public record CaptureResultInfo(string CaptureId, string FilePath, string FileName, long FileSize, string CapturedAt);

public sealed class EdsdkCameraManager : IDisposable
{
    private readonly string _saveDir;
    private readonly ConcurrentQueue<Action> _staQueue = new();
    private readonly Thread _staThread;
    private volatile bool _running = true;

    private bool _sdkInitialized;
    private bool _sessionOpen;
    private bool _liveViewEnabled;
    private bool _liveViewInterrupted;
    private IntPtr _cameraRef = IntPtr.Zero;

    private EdsdkNative.EdsObjectEventHandler? _objectHandler;
    private EdsdkNative.EdsStateEventHandler? _stateHandler;

    private string? _activeCaptureId;
    private TaskCompletionSource<CaptureResultInfo>? _activeCaptureTcs;

    public string State { get; private set; } = "DISCONNECTED";
    public string CameraModel { get; private set; } = "Canon EOS 7D";
    public string PortName { get; private set; } = "";
    public double MeasuredFps { get; private set; }
    public string? LastError { get; private set; }
    public string? LastCaptureAt { get; private set; }

    public event Action<string, object?>? OnEvent;
    public event Action<byte[]>? OnLiveViewFrame;

    public EdsdkCameraManager(string saveDir)
    {
        _saveDir = saveDir;
        Directory.CreateDirectory(_saveDir);

        _staThread = new Thread(StaLoop)
        {
            IsBackground = true
        };
        _staThread.SetApartmentState(ApartmentState.STA);
        _staThread.Start();
    }

    private void StaLoop()
    {
        var lastEvf = DateTime.UtcNow;
        var fpsStart = DateTime.UtcNow;
        var fpsCount = 0;

        while (_running)
        {
            while (_staQueue.TryDequeue(out var work))
            {
                try { work(); }
                catch (Exception ex)
                {
                    LastError = ex.Message;
                    Emit("error", new { message = ex.Message });
                }
            }

            if (_sdkInitialized)
            {
                EdsdkNative.EdsGetEvent();
            }

            if (_sessionOpen && _liveViewEnabled &&
                (State == "LIVE_VIEW_ACTIVE" || State == "LIVE_VIEW_STARTING"))
            {
                var now = DateTime.UtcNow;
                if ((now - lastEvf).TotalMilliseconds >= 42)
                {
                    lastEvf = now;
                    if (TryDownloadEvfFrame(out var frameBytes))
                    {
                        if (_liveViewInterrupted)
                        {
                            _liveViewInterrupted = false;
                            Emit("statusChanged", GetStatusSnapshot());
                        }
                        if (State != "LIVE_VIEW_ACTIVE")
                        {
                            SetState("LIVE_VIEW_ACTIVE");
                        }
                        OnLiveViewFrame?.Invoke(frameBytes);

                        fpsCount++;
                        var elapsed = (now - fpsStart).TotalSeconds;
                        if (elapsed >= 1.0)
                        {
                            MeasuredFps = Math.Round(fpsCount / elapsed, 1);
                            fpsCount = 0;
                            fpsStart = now;
                        }
                    }
                }
            }

            Thread.Sleep(4);
        }
    }

    private Task<T> RunOnStaAsync<T>(Func<T> fn)
    {
        var tcs = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        _staQueue.Enqueue(() =>
        {
            try { tcs.SetResult(fn()); }
            catch (Exception ex) { tcs.SetException(ex); }
        });
        return tcs.Task;
    }

    private void SetState(string next)
    {
        State = next;
        Emit("statusChanged", GetStatusSnapshot());
    }

    private void Emit(string evt, object? payload) => OnEvent?.Invoke(evt, payload);

    public object GetStatusSnapshot() => new
    {
        state = State,
        initialized = _sdkInitialized,
        connected = _sessionOpen,
        liveViewActive = _liveViewEnabled && State == "LIVE_VIEW_ACTIVE",
        cameraModel = CameraModel,
        portName = PortName,
        measuredFps = MeasuredFps,
        lastCaptureAt = LastCaptureAt,
        lastError = LastError
    };

    public Task<object> InitializeAsync() => RunOnStaAsync(() =>
    {
        if (!_sdkInitialized)
        {
            var err = EdsdkNative.EdsInitializeSDK();
            if (err != EdsdkNative.EDS_ERR_OK)
            {
                LastError = $"EdsInitializeSDK failed (0x{err:X8}). Ensure EDSDK.dll is placed in native/canon-camera-service/lib/.";
                SetState("ERROR");
                throw new InvalidOperationException(LastError);
            }
            _sdkInitialized = true;
            SetState("INITIALIZED");
        }
        return GetStatusSnapshot();
    });

    public Task<List<CameraDeviceInfo>> DiscoverAsync() => RunOnStaAsync(() =>
    {
        if (!_sdkInitialized)
        {
            var initErr = EdsdkNative.EdsInitializeSDK();
            if (initErr != EdsdkNative.EDS_ERR_OK)
            {
                throw new InvalidOperationException($"EdsInitializeSDK failed (0x{initErr:X8}).");
            }
            _sdkInitialized = true;
        }

        var devices = new List<CameraDeviceInfo>();
        var listErr = EdsdkNative.EdsGetCameraList(out var listRef);
        if (listErr != EdsdkNative.EDS_ERR_OK)
        {
            throw new InvalidOperationException($"EdsGetCameraList failed (0x{listErr:X8}).");
        }

        try
        {
            EdsdkNative.EdsGetChildCount(listRef, out int count);
            for (int i = 0; i < count; i++)
            {
                EdsdkNative.EdsGetChildAtIndex(listRef, i, out var camRef);
                EdsdkNative.EdsGetDeviceInfo(camRef, out var info);
                devices.Add(new CameraDeviceInfo(
                    i.ToString(),
                    string.IsNullOrWhiteSpace(info.szDeviceDescription) ? "Canon EOS 7D" : info.szDeviceDescription,
                    info.szPortName ?? ""
                ));
                EdsdkNative.EdsRelease(camRef);
            }
            return devices;
        }
        finally
        {
            EdsdkNative.EdsRelease(listRef);
        }
    });

    public Task<object> ConnectAsync(int deviceIndex = 0) => RunOnStaAsync(() =>
    {
        if (_sessionOpen && _cameraRef != IntPtr.Zero)
            return GetStatusSnapshot();

        LastError = null;
        if (!_sdkInitialized)
        {
            var initErr = EdsdkNative.EdsInitializeSDK();
            if (initErr != EdsdkNative.EDS_ERR_OK)
            {
                LastError = $"EdsInitializeSDK failed (0x{initErr:X8}).";
                SetState("ERROR");
                throw new InvalidOperationException(LastError);
            }
            _sdkInitialized = true;
        }

        var listErr = EdsdkNative.EdsGetCameraList(out var listRef);
        if (listErr != EdsdkNative.EDS_ERR_OK)
        {
            LastError = $"EdsGetCameraList failed (0x{listErr:X8}).";
            SetState("ERROR");
            throw new InvalidOperationException(LastError);
        }

        try
        {
            EdsdkNative.EdsGetChildCount(listRef, out int count);
            if (count == 0)
            {
                LastError = "No Canon EOS camera detected via USB. Power on EOS 7D and close EOS Utility.";
                SetState("DISCONNECTED");
                throw new InvalidOperationException(LastError);
            }

            var idx = Math.Clamp(deviceIndex, 0, count - 1);
            EdsdkNative.EdsGetChildAtIndex(listRef, idx, out _cameraRef);
            EdsdkNative.EdsGetDeviceInfo(_cameraRef, out var info);
            CameraModel = string.IsNullOrWhiteSpace(info.szDeviceDescription) ? "Canon EOS 7D" : info.szDeviceDescription;
            PortName = info.szPortName ?? "";

            var openErr = EdsdkNative.EdsOpenSession(_cameraRef);
            if (openErr != EdsdkNative.EDS_ERR_OK)
            {
                EdsdkNative.EdsCloseSession(_cameraRef);
                Thread.Sleep(150);
                openErr = EdsdkNative.EdsOpenSession(_cameraRef);
            }

            if (openErr != EdsdkNative.EDS_ERR_OK)
            {
                EdsdkNative.EdsRelease(_cameraRef);
                _cameraRef = IntPtr.Zero;
                LastError = $"EdsOpenSession failed (0x{openErr:X8}). Close EOS Utility and power-cycle the camera.";
                SetState("ERROR");
                throw new InvalidOperationException(LastError);
            }

            _sessionOpen = true;
            _objectHandler = HandleObjectEvent;
            _stateHandler = HandleStateEvent;
            EdsdkNative.EdsSetObjectEventHandler(_cameraRef, EdsdkNative.kEdsObjectEvent_All, _objectHandler, IntPtr.Zero);
            EdsdkNative.EdsSetCameraStateEventHandler(_cameraRef, EdsdkNative.kEdsStateEvent_All, _stateHandler, IntPtr.Zero);

            uint saveTo = EdsdkNative.kEdsSaveTo_Host;
            EdsdkNative.EdsSetPropertyData(_cameraRef, EdsdkNative.kEdsPropID_SaveTo, 0, sizeof(uint), ref saveTo);

            var cap = new EdsdkNative.EdsCapacity
            {
                numberOfFreeClusters = 0x7FFFFFFF,
                bytesPerSector = 0x1000,
                reset = 1
            };
            EdsdkNative.EdsSetCapacity(_cameraRef, cap);

            SetState("CONNECTED");
            return GetStatusSnapshot();
        }
        finally
        {
            EdsdkNative.EdsRelease(listRef);
        }
    });

    public Task DisconnectAsync() => RunOnStaAsync(() =>
    {
        StopLiveViewInternal();
        if (_sessionOpen && _cameraRef != IntPtr.Zero)
        {
            EdsdkNative.EdsCloseSession(_cameraRef);
            EdsdkNative.EdsRelease(_cameraRef);
            _cameraRef = IntPtr.Zero;
            _sessionOpen = false;
        }
        SetState("DISCONNECTED");
        return true;
    });

    public Task StartLiveViewAsync() => RunOnStaAsync(() =>
    {
        if (!_sessionOpen || _cameraRef == IntPtr.Zero)
            throw new InvalidOperationException("Canon EOS 7D is not connected.");

        SetState("LIVE_VIEW_STARTING");
        uint evfMode = 1;
        EdsdkNative.EdsSetPropertyData(_cameraRef, EdsdkNative.kEdsPropID_Evf_Mode, 0, sizeof(uint), ref evfMode);
        uint device = EdsdkNative.kEdsEvfOutputDevice_PC;
        var err = EdsdkNative.EdsSetPropertyData(_cameraRef, EdsdkNative.kEdsPropID_Evf_OutputDevice, 0, sizeof(uint), ref device);
        if (err != EdsdkNative.EDS_ERR_OK)
        {
            LastError = $"Failed to start Live View (0x{err:X8}). Ensure 'Live View shoot.' is Enabled in EOS 7D menu.";
            SetState("ERROR");
            throw new InvalidOperationException(LastError);
        }
        _liveViewEnabled = true;
        return true;
    });

    public Task StopLiveViewAsync() => RunOnStaAsync(() =>
    {
        StopLiveViewInternal();
        if (_sessionOpen) SetState("CONNECTED");
        return true;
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

    private bool TryDownloadEvfFrame(out byte[] jpegBytes)
    {
        jpegBytes = Array.Empty<byte>();
        IntPtr stream = IntPtr.Zero;
        IntPtr evfRef = IntPtr.Zero;

        try
        {
            if (EdsdkNative.EdsCreateMemoryStream(0, out stream) != EdsdkNative.EDS_ERR_OK) return false;
            if (EdsdkNative.EdsCreateEvfImageRef(stream, out evfRef) != EdsdkNative.EDS_ERR_OK) return false;

            var err = EdsdkNative.EdsDownloadEvfImage(_cameraRef, evfRef);
            if (err != EdsdkNative.EDS_ERR_OK) return false;

            EdsdkNative.EdsGetLength(stream, out ulong len);
            if (len == 0) return false;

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

    public async Task<CaptureResultInfo> CapturePhotoAsync()
    {
        if (!_sessionOpen || _cameraRef == IntPtr.Zero)
            throw new InvalidOperationException("Canon EOS 7D is not connected.");
        if (_activeCaptureTcs != null)
            throw new InvalidOperationException("A capture is already in progress.");

        var captureId = $"cap_{DateTimeOffset.UtcNow:yyyyMMddHHmmss}_{Guid.NewGuid().ToString("N")[..6]}";
        var tcs = new TaskCompletionSource<CaptureResultInfo>(TaskCreationOptions.RunContinuationsAsynchronously);
        _activeCaptureId = captureId;
        _activeCaptureTcs = tcs;

        await RunOnStaAsync(() =>
        {
            SetState("CAPTURING");
            _liveViewInterrupted = true;
            Emit("captureProgress", new { captureId, stage = "shutter" });

            var err = EdsdkNative.EdsSendCommand(_cameraRef, EdsdkNative.kEdsCameraCommand_TakePicture, 0);
            if (err != EdsdkNative.EDS_ERR_OK)
            {
                _activeCaptureTcs = null;
                _activeCaptureId = null;
                LastError = $"Shutter trigger failed (0x{err:X8}).";
                SetState("CONNECTED");
                throw new InvalidOperationException(LastError);
            }
            return true;
        });

        using var cts = new CancellationTokenSource(15000);
        cts.Token.Register(() => tcs.TrySetException(new TimeoutException("Timed out waiting for photo transfer from Canon EOS 7D.")));

        try
        {
            return await tcs.Task;
        }
        finally
        {
            _activeCaptureTcs = null;
            _activeCaptureId = null;
        }
    }

    private uint HandleObjectEvent(uint inEvent, IntPtr inRef, IntPtr inContext)
    {
        if (inEvent == EdsdkNative.kEdsObjectEvent_DirItemRequestTransfer && inRef != IntPtr.Zero)
        {
            try
            {
                EdsdkNative.EdsGetDirectoryItemInfo(inRef, out var info);
                var fileName = $"{_activeCaptureId ?? DateTime.UtcNow.Ticks.ToString()}_{info.szFileName}";
                var filePath = Path.Combine(_saveDir, fileName);

                Emit("captureProgress", new { captureId = _activeCaptureId, stage = "transferring" });
                EdsdkNative.EdsCreateMemoryStream(info.size, out var stream);
                EdsdkNative.EdsDownload(inRef, info.size, stream);
                EdsdkNative.EdsDownloadComplete(inRef);

                EdsdkNative.EdsGetPointer(stream, out var ptr);
                EdsdkNative.EdsGetLength(stream, out var len);
                var bytes = new byte[len];
                Marshal.Copy(ptr, bytes, 0, (int)len);
                File.WriteAllBytes(filePath, bytes);
                EdsdkNative.EdsRelease(stream);

                LastCaptureAt = DateTimeOffset.UtcNow.ToString("O");
                var result = new CaptureResultInfo(
                    _activeCaptureId ?? Guid.NewGuid().ToString("N"),
                    filePath,
                    fileName,
                    (long)len,
                    LastCaptureAt
                );
                _activeCaptureTcs?.TrySetResult(result);
                Emit("captureCompleted", result);
                SetState(_liveViewEnabled ? "LIVE_VIEW_ACTIVE" : "CONNECTED");
            }
            catch (Exception ex)
            {
                LastError = ex.Message;
                _activeCaptureTcs?.TrySetException(ex);
                Emit("error", new { message = ex.Message });
                SetState("CONNECTED");
            }
            finally
            {
                EdsdkNative.EdsRelease(inRef);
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
            if (_cameraRef != IntPtr.Zero)
            {
                EdsdkNative.EdsRelease(_cameraRef);
                _cameraRef = IntPtr.Zero;
            }
            MeasuredFps = 0;
            SetState("DISCONNECTED");
        }
        return EdsdkNative.EDS_ERR_OK;
    }

    public void Dispose()
    {
        _running = false;
        try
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
        }
        catch { /* ignore shutdown errors */ }
    }
}
