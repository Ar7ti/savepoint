// Every 3 seconds prints the path of the app whose window is in front. Reads nothing else.
#define UNICODE
#include <windows.h>
int WINAPI wWinMain(HINSTANCE a, HINSTANCE b, PWSTR c, int d) {
  HANDLE out = GetStdHandle(STD_OUTPUT_HANDLE);
  for (;;) {
    WCHAR path[1024] = L""; char line[4096]; DWORD pid = 0, n = 1023, w;
    HWND h = GetForegroundWindow();
    if (h) GetWindowThreadProcessId(h, &pid);
    HANDLE p = pid ? OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid) : NULL;
    if (p) { if (!QueryFullProcessImageNameW(p, 0, path, &n)) path[0] = 0; CloseHandle(p); }
    int len = WideCharToMultiByte(CP_UTF8, 0, path, -1, line, sizeof line - 2, NULL, NULL);
    if (len < 1) len = 1;
    line[len - 1] = '\n';
    if (!WriteFile(out, line, len, &w, NULL)) return 0; // the app has quit
    Sleep(3000);
  }
}
