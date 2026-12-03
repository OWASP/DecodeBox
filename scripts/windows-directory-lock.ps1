# Node exposes no directory-relative open on Windows. Pin each path component
# without FILE_SHARE_DELETE or FILE_SHARE_WRITE until the caller releases it.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
Add-Type -TypeDefinition @"
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

public static class DirectoryPin {
    [StructLayout(LayoutKind.Sequential)]
    struct AttributeTag { public uint Attributes, Tag; }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern SafeFileHandle CreateFile(string path, uint access, uint share,
        IntPtr security, uint disposition, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GetFileInformationByHandleEx(SafeFileHandle file, int infoClass,
        out AttributeTag info, uint size);
    [StructLayout(LayoutKind.Sequential)]
    struct IoStatus { public IntPtr Status, Information; }
    [DllImport("ntdll.dll")]
    static extern int NtSetInformationFile(SafeFileHandle file, out IoStatus status,
        IntPtr info, uint size, int infoClass);
    [DllImport("ntdll.dll")]
    static extern int RtlNtStatusToDosError(int status);

    public static void Install(string source, string name, bool replace) {
        // A single name and a null RootDirectory rename inside the source handle's
        // own directory. No second open of that directory for write sharing is needed.
        byte[] suffix = System.Text.Encoding.Unicode.GetBytes(name);
        int lengthOffset = 2 * IntPtr.Size;
        int size = lengthOffset + 4 + suffix.Length + 2;
        IntPtr info = Marshal.AllocHGlobal(size);
        try {
            Marshal.Copy(new byte[size], 0, info, size);
            Marshal.WriteInt32(info, replace ? 1 : 0);
            Marshal.WriteInt32(info, lengthOffset, suffix.Length);
            Marshal.Copy(suffix, 0, IntPtr.Add(info, lengthOffset + 4), suffix.Length);
            using (var file = CreateFile(source, 0x10000, 1, IntPtr.Zero, 3, 0x02200000, IntPtr.Zero)) {
                if (file.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
                IoStatus ios;
                int status = NtSetInformationFile(file, out ios, info, (uint)size, 10);
                if (status < 0) throw new Win32Exception(RtlNtStatusToDosError(status));
            }
        } finally { Marshal.FreeHGlobal(info); }
    }

    public static SafeFileHandle Open(string path) {
        // OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT.
        // FILE_LIST_DIRECTORY participates in share checks; metadata-only access does not.
        var h = CreateFile(path, 0x81, 1, IntPtr.Zero, 3, 0x02200000, IntPtr.Zero);
        try {
            if (h.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
            AttributeTag info;
            if (!GetFileInformationByHandleEx(h, 9, out info, 8))
                throw new Win32Exception(Marshal.GetLastWin32Error());
            if ((info.Attributes & 0x410) != 0x10)
                throw new System.IO.IOException("Expected directory, refusing link or file: " + path);
            return h;
        } catch { h.Dispose(); throw; }
    }
}
"@
$locks = @{}
while ($null -ne ($line = [Console]::ReadLine())) {
    $request = ConvertFrom-Json $line
    $held = New-Object 'System.Collections.Generic.List[IDisposable]'
    try {
        if ($request.op -eq 'install') {
            [DirectoryPin]::Install($request.source, $request.name, $request.replace)
        } elseif ($request.op -eq 'release') {
            foreach ($handle in $locks[$request.id]) { $handle.Dispose() }
            $locks.Remove($request.id)
        } else {
            $root = [IO.Path]::GetPathRoot($request.path)
            $current = $root
            foreach ($part in $request.path.Substring($root.Length).Split('\', [StringSplitOptions]::RemoveEmptyEntries)) {
                $current = [IO.Path]::Combine($current, $part)
                try { $held.Add([DirectoryPin]::Open($current)) }
                catch {
                    $cause = $_.Exception.GetBaseException()
                    if (!$request.create -or $cause.NativeErrorCode -notin 2,3) { throw }
                    [void][IO.Directory]::CreateDirectory($current)
                    $held.Add([DirectoryPin]::Open($current))
                }
            }
            $locks[$request.id] = $held
        }
        [Console]::WriteLine('{}')
    } catch {
        foreach ($handle in $held) { $handle.Dispose() }
        $cause = $_.Exception.GetBaseException()
        [Console]::WriteLine((@{error=$cause.Message; code=$cause.NativeErrorCode} | ConvertTo-Json -Compress))
    }
}
