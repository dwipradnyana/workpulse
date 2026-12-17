/// Returns OS user-input idle duration in seconds.
/// On non-Windows platforms this returns 0 so development builds remain portable.
#[cfg(windows)]
pub fn get_idle_seconds() -> u64 {
    use windows_sys::Win32::System::SystemInformation::GetTickCount64;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};

    unsafe {
        let mut info: LASTINPUTINFO = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<LASTINPUTINFO>() as u32;
        if GetLastInputInfo(&mut info) == 0 {
            return 0;
        }
        let now_tick = GetTickCount64() as u32;
        let idle_ms = now_tick.wrapping_sub(info.dwTime) as u64;
        idle_ms / 1000
    }
}

#[cfg(not(windows))]
pub fn get_idle_seconds() -> u64 {
    0
}
