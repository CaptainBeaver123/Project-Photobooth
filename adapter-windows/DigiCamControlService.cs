using System.Collections.Concurrent;
using System.Text;

namespace PhotoboothAndra.DigiCamAdapter;

public enum AdapterCameraState
{
    ADAPTER_AVAILABLE,
    CAMERA_CONNECTED,
    LIVE_VIEW_INITIALIZING,
    LIVE_VIEW_ACTIVE,
    CAPTURING,
    CAMERA_DISCONNECTED,
    STREAM_ERROR
}

public record AdapterCaptureRecord(
    string CaptureId,
    string Status,
    string? FileName,
    string? FilePath,
    long? FileSize,
    string? Error,
    DateTimeOffset CreatedAt
);

public sealed class DigiCamControlService : IDisposable
{
    private readonly ILogger<DigiCamControlService> _logger;
    private readonly string _controlUrl;
    private readonly string _mjpegUrl;
    private readonly string _saveDir;
    private readonly string _watchFolder;
    private readonly int _captureTimeoutMs;

    private readonly HttpClient _http;
    private readonly HttpClient _streamHttp;
    private readonly CancellationTokenSource _cts = new();
    private readonly ConcurrentDictionary<string, AdapterCaptureRecord> _captures = new();
    private readonly SemaphoreSlim _captureLock = new(1, 1);

    private byte[]? _latestFrame;
    private DateTimeOffset? _lastFrameAt;
    private long _framesRelayed;
    private double _measuredFps;
    private bool _digiCamReachable;
    private bool _cameraConnected;
    private bool _liveViewActive;
    private string? _lastError;
    private string? _lastCaptureId;
    private DateTimeOffset? _lastCaptureAt;
    private string _cameraModel = "Canon EOS 7D";

    public AdapterCameraState State { get; private set; } = AdapterCameraState.ADAPTER_AVAILABLE;
    public DateTimeOffset StartedAt { get; } = DateTimeOffset.UtcNow;

    public event Action<string, object?>? OnEvent;
    public event Action<byte[]>? OnLiveViewFrame;

    public DigiCamControlService(ILogger<DigiCamControlService> logger, IConfiguration config)
    {
        _logger = logger;
        _controlUrl = (config["Adapter:DigiCamControlControlUrl"] ?? "http://127.0.0.1:5513").TrimEnd('/');
        _mjpegUrl = config["Adapter:DigiCamControlMjpegUrl"] ?? "http://127.0.0.1:5514/live";
        _saveDir = Path.GetFullPath(config["Adapter:SaveDirectory"] ?? "captures");
        _watchFolder = config["Adapter:CaptureWatchFolder"] ?? "";
        _captureTimeoutMs = config.GetValue("Adapter:CaptureTimeoutMs", 15000);
        Directory.CreateDirectory(_saveDir);

        _http = new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
        _streamHttp = new HttpClient { Timeout = Timeout.InfiniteTimeSpan };

        _ = Task.Run(() => RunControlMonitorLoopAsync(_cts.Token));
        _ = Task.Run(() => RunMjpegRelayLoopAsync(_cts.Token));
    }

    public object GetHealthSnapshot() => new
    {
        ok = true,
        adapter = "PhotoboothAndra.DigiCamAdapter",
        uptimeSeconds = Math.Round((DateTimeOffset.UtcNow - StartedAt).TotalSeconds, 1),
        controlUrl = _controlUrl,
        mjpegUrl = _mjpegUrl,
        digiCamControlReachable = _digiCamReachable,
        cameraConnected = _cameraConnected,
        liveViewActive = _liveViewActive
    };

    public object GetStatusSnapshot() => new
    {
        adapterAvailable = true,
        digiCamControlReachable = _digiCamReachable,
        cameraConnected = _cameraConnected,
        cameraModel = _cameraModel,
        state = State.ToString(),
        liveViewActive = _liveViewActive,
        measuredFps = _measuredFps,
        framesRelayed = _framesRelayed,
        lastFrameAt = _lastFrameAt?.ToString("O"),
        lastCaptureId = _lastCaptureId,
        lastCaptureAt = _lastCaptureAt?.ToString("O"),
        lastError = _lastError
    };

    public byte[]? GetLatestFrame() => _latestFrame;

    public AdapterCaptureRecord? GetCapture(string captureId) =>
        _captures.TryGetValue(captureId, out var rec) ? rec : null;

    private void SetState(AdapterCameraState next)
    {
        if (State != next)
        {
            State = next;
            OnEvent?.Invoke("camera.status", GetStatusSnapshot());
        }
    }

    private async Task RunControlMonitorLoopAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                var res = await _http.GetAsync($"{_controlUrl}/?CMD=Get&PARAM=IsConnected", ct);
                _digiCamReachable = res.IsSuccessStatusCode;
                if (_digiCamReachable)
                {
                    var body = (await res.Content.ReadAsStringAsync(ct)).Trim();
                    _cameraConnected = !body.Equals("false", StringComparison.OrdinalIgnoreCase)
                        && !body.Contains("no camera", StringComparison.OrdinalIgnoreCase);

                    if (!_cameraConnected)
                    {
                        _liveViewActive = false;
                        SetState(AdapterCameraState.CAMERA_DISCONNECTED);
                    }
                    else if (State != AdapterCameraState.CAPTURING && !_liveViewActive)
                    {
                        SetState(AdapterCameraState.CAMERA_CONNECTED);
                    }
                }
                else
                {
                    _cameraConnected = false;
                    _liveViewActive = false;
                    SetState(AdapterCameraState.CAMERA_DISCONNECTED);
                }
            }
            catch
            {
                _digiCamReachable = false;
                _cameraConnected = false;
                if (!_liveViewActive && State != AdapterCameraState.CAPTURING)
                {
                    SetState(AdapterCameraState.ADAPTER_AVAILABLE);
                }
            }

            try { await Task.Delay(2000, ct); } catch { break; }
        }
    }

    public async Task<object> EnsureLiveViewAsync(CancellationToken ct = default)
    {
        if (!_liveViewActive)
        {
            SetState(AdapterCameraState.LIVE_VIEW_INITIALIZING);
        }

        try
        {
            await _http.GetAsync($"{_controlUrl}/?CMD=LiveViewWnd_Show", ct);
        }
        catch (Exception ex)
        {
            _logger.LogDebug("LiveViewWnd_Show notice: {Msg}", ex.Message);
        }

        return GetStatusSnapshot();
    }

    private async Task RunMjpegRelayLoopAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Get, _mjpegUrl);
                using var res = await _streamHttp.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
                res.EnsureSuccessStatusCode();

                _lastError = null;
                _logger.LogInformation("Connected to digiCamControl MJPEG stream ({Url})", _mjpegUrl);
                await using var stream = await res.Content.ReadAsStreamAsync(ct);

                var fpsCount = 0;
                var fpsWindowStart = DateTime.UtcNow;
                var buffer = new byte[64 * 1024];
                using var acc = new MemoryStream();

                while (!ct.IsCancellationRequested)
                {
                    using var readCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                    readCts.CancelAfter(TimeSpan.FromSeconds(4));
                    var read = await stream.ReadAsync(buffer, readCts.Token);
                    if (read == 0) break;

                    acc.Write(buffer, 0, read);
                    var data = acc.GetBuffer();
                    var len = (int)acc.Length;

                    var consumed = ExtractCompleteJpegs(data, len, jpeg =>
                    {
                        _latestFrame = jpeg;
                        _lastFrameAt = DateTimeOffset.UtcNow;
                        _framesRelayed++;
                        _digiCamReachable = true;
                        _cameraConnected = true;

                        if (!_liveViewActive)
                        {
                            _liveViewActive = true;
                            SetState(AdapterCameraState.LIVE_VIEW_ACTIVE);
                            OnEvent?.Invoke("liveview.resumed", new { timestamp = DateTimeOffset.UtcNow });
                        }
                        else if (State != AdapterCameraState.CAPTURING && State != AdapterCameraState.LIVE_VIEW_ACTIVE)
                        {
                            SetState(AdapterCameraState.LIVE_VIEW_ACTIVE);
                        }

                        OnLiveViewFrame?.Invoke(jpeg);

                        fpsCount++;
                        var elapsed = (DateTime.UtcNow - fpsWindowStart).TotalSeconds;
                        if (elapsed >= 1.0)
                        {
                            _measuredFps = Math.Round(fpsCount / elapsed, 1);
                            fpsCount = 0;
                            fpsWindowStart = DateTime.UtcNow;
                            OnEvent?.Invoke("camera.status", GetStatusSnapshot());
                        }
                    });

                    if (consumed > 0)
                    {
                        var remaining = len - consumed;
                        if (remaining > 0)
                        {
                            Buffer.BlockCopy(data, consumed, data, 0, remaining);
                        }
                        acc.SetLength(remaining);
                    }
                    else if (len > 4 * 1024 * 1024)
                    {
                        // Guard against unbounded buffer if stream is malformed
                        acc.SetLength(0);
                    }
                }
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _lastError = $"MJPEG stream unavailable ({ex.Message}). Ensure digiCamControl Web Server & Live View are active.";
                if (_liveViewActive)
                {
                    _liveViewActive = false;
                    OnEvent?.Invoke("liveview.interrupted", new { reason = ex.Message });
                }
                _measuredFps = 0;
                SetState(_digiCamReachable ? AdapterCameraState.STREAM_ERROR : AdapterCameraState.ADAPTER_AVAILABLE);
                _logger.LogWarning("MJPEG relay reconnecting: {Msg}", ex.Message);

                if (_cameraConnected)
                {
                    try { await _http.GetAsync($"{_controlUrl}/?CMD=LiveViewWnd_Show", ct); }
                    catch { /* ignore */ }
                }
            }

            try { await Task.Delay(1200, ct); } catch { break; }
        }
    }

    private static int ExtractCompleteJpegs(byte[] data, int length, Action<byte[]> onJpeg)
    {
        var cursor = 0;
        while (cursor < length - 1)
        {
            // Find JPEG SOI (0xFF 0xD8)
            var soi = -1;
            for (var i = cursor; i < length - 1; i++)
            {
                if (data[i] == 0xFF && data[i + 1] == 0xD8)
                {
                    soi = i;
                    break;
                }
            }
            if (soi < 0)
            {
                return Math.Max(0, length - 1);
            }

            // Check if a Content-Length header precedes SOI in the multipart chunk
            var contentLength = TryParseContentLength(data, cursor, soi);
            if (contentLength > 0)
            {
                if (soi + contentLength <= length)
                {
                    var jpeg = new byte[contentLength];
                    Buffer.BlockCopy(data, soi, jpeg, 0, contentLength);
                    onJpeg(jpeg);
                    cursor = soi + contentLength;
                    continue;
                }
                // Wait for remaining bytes of this frame
                return soi;
            }

            // Fallback: find JPEG EOI (0xFF 0xD9)
            var eoi = -1;
            for (var i = soi + 2; i < length - 1; i++)
            {
                if (data[i] == 0xFF && data[i + 1] == 0xD9)
                {
                    eoi = i + 2;
                    break;
                }
            }
            if (eoi < 0)
            {
                return soi;
            }

            var frame = new byte[eoi - soi];
            Buffer.BlockCopy(data, soi, frame, 0, frame.Length);
            onJpeg(frame);
            cursor = eoi;
        }
        return cursor;
    }

    private static int TryParseContentLength(byte[] data, int start, int end)
    {
        if (end <= start) return -1;
        var headerLen = Math.Min(end - start, 512);
        var headerStart = end - headerLen;
        var headerText = Encoding.ASCII.GetString(data, headerStart, headerLen);
        var idx = headerText.LastIndexOf("Content-Length:", StringComparison.OrdinalIgnoreCase);
        if (idx < 0) return -1;

        var lineEnd = headerText.IndexOf('\n', idx);
        var valSpan = lineEnd > idx
            ? headerText[(idx + 15)..lineEnd]
            : headerText[(idx + 15)..];
        return int.TryParse(valSpan.Trim(), out var parsed) ? parsed : -1;
    }

    public async Task<AdapterCaptureRecord> CapturePhotoAsync(CancellationToken ct = default)
    {
        await _captureLock.WaitAsync(ct);
        try
        {
            if (!_digiCamReachable)
            {
                throw new InvalidOperationException("digiCamControl Web Server (port 5513) is not reachable.");
            }

            var captureId = $"cap_{DateTimeOffset.UtcNow:yyyyMMddHHmmss}_{Guid.NewGuid().ToString("N")[..6]}";
            SetState(AdapterCameraState.CAPTURING);
            OnEvent?.Invoke("liveview.interrupted", new { captureId });

            var prevLast = await GetLastCapturedNameAsync(ct);
            var sessionFolder = await GetSessionFolderAsync(ct);
            var captureTriggeredAt = DateTime.UtcNow;

            var capRes = await _http.GetAsync($"{_controlUrl}/?CMD=Capture", ct);
            if (!capRes.IsSuccessStatusCode)
            {
                throw new InvalidOperationException($"digiCamControl Capture failed ({(int)capRes.StatusCode}).");
            }

            byte[]? imageBytes = null;
            string? resolvedName = null;
            var deadline = DateTime.UtcNow.AddMilliseconds(_captureTimeoutMs);

            var searchDirs = new List<string>();
            if (!string.IsNullOrWhiteSpace(_watchFolder) && Directory.Exists(_watchFolder))
                searchDirs.Add(_watchFolder);
            if (!string.IsNullOrWhiteSpace(sessionFolder) && Directory.Exists(sessionFolder))
                searchDirs.Add(sessionFolder);
            var defaultDccDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.MyPictures),
                "digiCamControl"
            );
            if (Directory.Exists(defaultDccDir))
                searchDirs.Add(defaultDccDir);

            while (DateTime.UtcNow < deadline)
            {
                var currentLast = await GetLastCapturedNameAsync(ct);
                if (!string.IsNullOrWhiteSpace(currentLast) &&
                    !string.Equals(currentLast, prevLast, StringComparison.OrdinalIgnoreCase))
                {
                    imageBytes = await TryDownloadCapturedFileAsync(currentLast, searchDirs, ct);
                    if (imageBytes is { Length: > 0 })
                    {
                        resolvedName = Path.GetFileName(currentLast);
                        break;
                    }
                }

                foreach (var dir in searchDirs.Distinct(StringComparer.OrdinalIgnoreCase))
                {
                    try
                    {
                        var newest = new DirectoryInfo(dir)
                            .GetFiles("*.jpg", SearchOption.AllDirectories)
                            .Concat(new DirectoryInfo(dir).GetFiles("*.jpeg", SearchOption.AllDirectories))
                            .Where(f => f.LastWriteTimeUtc >= captureTriggeredAt.AddSeconds(-2))
                            .OrderByDescending(f => f.LastWriteTimeUtc)
                            .FirstOrDefault();

                        if (newest is not null && newest.Length > 0)
                        {
                            imageBytes = await ReadFileWithRetryAsync(newest.FullName, ct);
                            if (imageBytes is { Length: > 0 })
                            {
                                resolvedName = newest.Name;
                                break;
                            }
                        }
                    }
                    catch
                    {
                        // ignore transient folder enumeration errors
                    }
                }

                if (imageBytes is { Length: > 0 }) break;
                await Task.Delay(300, ct);
            }

            if (imageBytes is null || imageBytes.Length == 0)
            {
                _logger.LogWarning(
                    "Capture timed out. prevLast={PrevLast}, sessionFolder={SessionFolder}, searchDirs={Dirs}",
                    prevLast,
                    sessionFolder,
                    string.Join(";", searchDirs)
                );
                throw new TimeoutException("Shutter fired, but captured full-resolution photo could not be retrieved from digiCamControl.");
            }

            var outName = $"{captureId}_{resolvedName ?? "dslr.jpg"}";
            var outPath = Path.Combine(_saveDir, outName);
            await File.WriteAllBytesAsync(outPath, imageBytes, ct);

            var record = new AdapterCaptureRecord(
                captureId,
                "completed",
                outName,
                outPath,
                imageBytes.LongLength,
                null,
                DateTimeOffset.UtcNow
            );
            _captures[captureId] = record;
            _lastCaptureId = captureId;
            _lastCaptureAt = record.CreatedAt;

            SetState(_liveViewActive ? AdapterCameraState.LIVE_VIEW_ACTIVE : AdapterCameraState.CAMERA_CONNECTED);
            OnEvent?.Invoke("capture.completed", record);
            try { await _http.GetAsync($"{_controlUrl}/?CMD=LiveViewWnd_Show", ct); }
            catch { /* ignore */ }
            return record;
        }
        catch (Exception ex)
        {
            _lastError = ex.Message;
            SetState(_liveViewActive ? AdapterCameraState.LIVE_VIEW_ACTIVE : AdapterCameraState.CAMERA_CONNECTED);
            throw;
        }
        finally
        {
            _captureLock.Release();
        }
    }

    private static async Task<byte[]?> ReadFileWithRetryAsync(string path, CancellationToken ct)
    {
        for (var i = 0; i < 4; i++)
        {
            try
            {
                return await File.ReadAllBytesAsync(path, ct);
            }
            catch (IOException)
            {
                await Task.Delay(150, ct);
            }
        }
        return null;
    }

    private async Task<string?> GetSessionFolderAsync(CancellationToken ct)
    {
        var urls = new[]
        {
            $"{_controlUrl}/?CMD=Get&PARAM=session.folder",
            $"{_controlUrl}/?slc=get&param1=session.folder"
        };
        foreach (var url in urls)
        {
            try
            {
                var res = await _http.GetAsync(url, ct);
                if (!res.IsSuccessStatusCode) continue;
                var txt = (await res.Content.ReadAsStringAsync(ct)).Trim();
                if (!string.IsNullOrWhiteSpace(txt) &&
                    !txt.StartsWith("<", StringComparison.Ordinal) &&
                    Directory.Exists(txt))
                {
                    return txt;
                }
            }
            catch { /* try next */ }
        }
        return null;
    }

    private async Task<string?> GetLastCapturedNameAsync(CancellationToken ct)
    {
        var urls = new[]
        {
            $"{_controlUrl}/?CMD=Get&PARAM=LastCaptured",
            $"{_controlUrl}/?slc=get&param1=lastcaptured"
        };
        foreach (var url in urls)
        {
            try
            {
                var res = await _http.GetAsync(url, ct);
                if (!res.IsSuccessStatusCode) continue;
                var txt = (await res.Content.ReadAsStringAsync(ct)).Trim();
                if (!string.IsNullOrWhiteSpace(txt) &&
                    !txt.StartsWith("<", StringComparison.Ordinal) &&
                    !txt.Equals("OK", StringComparison.OrdinalIgnoreCase) &&
                    !txt.Equals("-", StringComparison.Ordinal))
                {
                    return txt;
                }
            }
            catch { /* try next */ }
        }
        return null;
    }

    private async Task<byte[]?> TryDownloadCapturedFileAsync(
        string lastCaptured,
        IEnumerable<string> searchDirs,
        CancellationToken ct)
    {
        if (File.Exists(lastCaptured))
        {
            var bytes = await ReadFileWithRetryAsync(lastCaptured, ct);
            if (bytes is { Length: > 0 }) return bytes;
        }

        var fileName = Path.GetFileName(lastCaptured);
        foreach (var dir in searchDirs)
        {
            try
            {
                var match = Directory.GetFiles(dir, fileName, SearchOption.AllDirectories).FirstOrDefault();
                if (match is not null)
                {
                    var bytes = await ReadFileWithRetryAsync(match, ct);
                    if (bytes is { Length: > 0 }) return bytes;
                }
            }
            catch { /* ignore */ }
        }

        var candidates = new[]
        {
            $"{_controlUrl}/image/{Uri.EscapeDataString(fileName)}",
            $"{_controlUrl}/{Uri.EscapeDataString(fileName)}"
        };

        foreach (var url in candidates)
        {
            try
            {
                var res = await _http.GetAsync(url, ct);
                if (res.IsSuccessStatusCode)
                {
                    var bytes = await res.Content.ReadAsByteArrayAsync(ct);
                    if (bytes.Length > 0) return bytes;
                }
            }
            catch
            {
                // try next candidate
            }
        }
        return null;
    }

    public void Dispose()
    {
        _cts.Cancel();
        _http.Dispose();
        _streamHttp.Dispose();
        _captureLock.Dispose();
        _cts.Dispose();
    }
}
