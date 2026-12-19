using System.Runtime.InteropServices;

namespace PhotoboothAndra.CanonBridge;

public static class EdsdkNative
{
    private const string DllName = "libs/EDSDK.dll";

    public const uint EDS_ERR_OK = 0x00000000;
    public const uint EDS_ERR_DEVICE_BUSY = 0x00000081;
    public const uint EDS_ERR_OBJECT_NOTREADY = 0x0000A102;

    // Property IDs
    public const uint kEdsPropID_ProductName = 0x00000002;
    public const uint kEdsPropID_BodyIDEx = 0x00000015;
    public const uint kEdsPropID_SaveTo = 0x0000000B;
    public const uint kEdsPropID_ImageQuality = 0x00000100;
    public const uint kEdsPropID_WhiteBalance = 0x00000106;
    public const uint kEdsPropID_ISOSpeed = 0x00000402;
    public const uint kEdsPropID_Av = 0x00000405;
    public const uint kEdsPropID_Tv = 0x00000406;
    public const uint kEdsPropID_ExposureCompensation = 0x00000407;
    public const uint kEdsPropID_Evf_OutputDevice = 0x00000500;
    public const uint kEdsPropID_Evf_Mode = 0x00000501;

    // SaveTo targets
    public const uint kEdsSaveTo_Host = 2;

    // EVF output devices
    public const uint kEdsEvfOutputDevice_TFT = 1;
    public const uint kEdsEvfOutputDevice_PC = 2;

    // Camera commands
    public const uint kEdsCameraCommand_TakePicture = 0x00000000;

    // Object events
    public const uint kEdsObjectEvent_All = 0x00000200;
    public const uint kEdsObjectEvent_DirItemRequestTransfer = 0x00000208;

    // State events
    public const uint kEdsStateEvent_All = 0x00000300;
    public const uint kEdsStateEvent_Shutdown = 0x00000301;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public struct EdsDeviceInfo
    {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)]
        public string szPortName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)]
        public string szDeviceDescription;
        public uint DeviceSubType;
        public uint reserved;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public struct EdsDirectoryItemInfo
    {
        public ulong size;
        public int isFolder;
        public uint groupID;
        public uint option;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)]
        public string szFileName;
        public uint format;
        public uint dateTime;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct EdsCapacity
    {
        public int numberOfFreeClusters;
        public int bytesPerSector;
        public int reset;
    }

    public delegate uint EdsObjectEventHandler(uint inEvent, IntPtr inRef, IntPtr inContext);
    public delegate uint EdsStateEventHandler(uint inEvent, uint inParameter, IntPtr inContext);

    [DllImport(DllName)]
    public static extern uint EdsInitializeSDK();

    [DllImport(DllName)]
    public static extern uint EdsTerminateSDK();

    [DllImport(DllName)]
    public static extern uint EdsGetCameraList(out IntPtr outCameraListRef);

    [DllImport(DllName)]
    public static extern uint EdsGetChildCount(IntPtr inRef, out int outCount);

    [DllImport(DllName)]
    public static extern uint EdsGetChildAtIndex(IntPtr inRef, int inIndex, out IntPtr outChildRef);

    [DllImport(DllName)]
    public static extern uint EdsGetDeviceInfo(IntPtr inCameraRef, out EdsDeviceInfo outDeviceInfo);

    [DllImport(DllName)]
    public static extern uint EdsOpenSession(IntPtr inCameraRef);

    [DllImport(DllName)]
    public static extern uint EdsCloseSession(IntPtr inCameraRef);

    [DllImport(DllName)]
    public static extern uint EdsSendCommand(IntPtr inCameraRef, uint inCommand, int inParam);

    [DllImport(DllName)]
    public static extern uint EdsSetCapacity(IntPtr inCameraRef, EdsCapacity inCapacity);

    [DllImport(DllName)]
    public static extern uint EdsSetPropertyData(
        IntPtr inRef, uint inPropertyID, int inParam, int inPropertySize, ref uint inPropertyData);

    [DllImport(DllName)]
    public static extern uint EdsGetPropertyData(
        IntPtr inRef, uint inPropertyID, int inParam, int inPropertySize, out uint outPropertyData);

    [DllImport(DllName)]
    public static extern uint EdsCreateMemoryStream(ulong inBufferSize, out IntPtr outStream);

    [DllImport(DllName)]
    public static extern uint EdsCreateEvfImageRef(IntPtr inStreamRef, out IntPtr outEvfImageRef);

    [DllImport(DllName)]
    public static extern uint EdsDownloadEvfImage(IntPtr inCameraRef, IntPtr inEvfImageRef);

    [DllImport(DllName)]
    public static extern uint EdsGetPointer(IntPtr inStream, out IntPtr outPointer);

    [DllImport(DllName)]
    public static extern uint EdsGetLength(IntPtr inStream, out ulong outLength);

    [DllImport(DllName)]
    public static extern uint EdsGetDirectoryItemInfo(IntPtr inDirItemRef, out EdsDirectoryItemInfo outDirItemInfo);

    [DllImport(DllName)]
    public static extern uint EdsDownload(IntPtr inDirItemRef, ulong inReadSize, IntPtr outStream);

    [DllImport(DllName)]
    public static extern uint EdsDownloadComplete(IntPtr inDirItemRef);

    [DllImport(DllName)]
    public static extern uint EdsSetObjectEventHandler(
        IntPtr inCameraRef, uint inEvent, EdsObjectEventHandler inHandler, IntPtr inContext);

    [DllImport(DllName)]
    public static extern uint EdsSetCameraStateEventHandler(
        IntPtr inCameraRef, uint inEvent, EdsStateEventHandler inHandler, IntPtr inContext);

    [DllImport(DllName)]
    public static extern uint EdsGetEvent();

    [DllImport(DllName)]
    public static extern uint EdsRelease(IntPtr inRef);
}
