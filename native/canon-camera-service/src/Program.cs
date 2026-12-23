using System.Text.Json;
using PhotoboothAndra.CanonService;

var saveDir = args.Length > 0
    ? args[0]
    : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "PhotoboothByAndra", "media", "photos");

using var manager = new EdsdkCameraManager(saveDir);
var writeLock = new object();

void SendJson(object payload)
{
    var line = JsonSerializer.Serialize(payload);
    lock (writeLock)
    {
        Console.Out.WriteLine(line);
        Console.Out.Flush();
    }
}

manager.OnEvent += (evt, data) => SendJson(new { type = "event", @event = evt, data });
manager.OnLiveViewFrame += (bytes) => SendJson(new
{
    type = "frame",
    data = Convert.ToBase64String(bytes)
});

string? input;
while ((input = Console.In.ReadLine()) != null)
{
    if (string.IsNullOrWhiteSpace(input)) continue;

    string id = "";
    try
    {
        using var doc = JsonDocument.Parse(input);
        var root = doc.RootElement;
        id = root.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? "" : "";
        var cmd = root.TryGetProperty("cmd", out var cmdEl) ? cmdEl.GetString() ?? "" : "";

        object? result = cmd switch
        {
            "initialize" => await manager.InitializeAsync(),
            "discover" => await manager.DiscoverAsync(),
            "connect" => await manager.ConnectAsync(
                root.TryGetProperty("deviceId", out var devEl) && int.TryParse(devEl.GetString(), out var dIdx) ? dIdx : 0
            ),
            "disconnect" => await manager.DisconnectAsync().ContinueWith(_ => (object)true),
            "getStatus" => manager.GetStatusSnapshot(),
            "startLiveView" => await manager.StartLiveViewAsync().ContinueWith(_ => (object)true),
            "stopLiveView" => await manager.StopLiveViewAsync().ContinueWith(_ => (object)true),
            "capturePhoto" => await manager.CapturePhotoAsync(),
            _ => throw new InvalidOperationException($"Unknown command: {cmd}")
        };

        SendJson(new { type = "response", id, ok = true, result });
    }
    catch (Exception ex)
    {
        SendJson(new { type = "response", id, ok = false, error = ex.Message });
    }
}
