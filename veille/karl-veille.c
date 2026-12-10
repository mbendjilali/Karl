// KarlVeille — petit programme qui attend Dofus et lance Karl.
// Il tourne seul en arrière-plan (environ 1 Mo de mémoire, priorité minimale) :
// toutes les 3 s, il regarde la liste des processus ; quand un processus "Dofus*.exe" apparaît
// et que Karl n'est pas déjà ouvert, il lance Karl.exe (rangé dans le même dossier).
// Karl se ferme tout seul quand Dofus se ferme ; KarlVeille, lui, continue d'attendre.

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <tlhelp32.h>
#include <wchar.h>

static int commence_par(const wchar_t *nom, const wchar_t *prefixe) {
    return _wcsnicmp(nom, prefixe, wcslen(prefixe)) == 0;
}

// renvoie 1 si un processus Dofus tourne ; *karl = 1 si Karl est déjà ouvert
static int etat(int *karl) {
    int dofus = 0;
    *karl = 0;
    HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snap == INVALID_HANDLE_VALUE) return -1;
    PROCESSENTRY32W pe;
    pe.dwSize = sizeof(pe);
    if (Process32FirstW(snap, &pe)) {
        do {
            const wchar_t *n = pe.szExeFile;
            size_t l = wcslen(n);
            if (commence_par(n, L"dofus") && l > 4 && _wcsicmp(n + l - 4, L".exe") == 0) dofus = 1;
            if (_wcsicmp(n, L"Karl.exe") == 0) *karl = 1;
        } while (Process32NextW(snap, &pe));
    }
    CloseHandle(snap);
    return dofus;
}

static void lance_karl(void) {
    wchar_t chemin[MAX_PATH], dossier[MAX_PATH], ligne[MAX_PATH + 32];
    DWORD n = GetModuleFileNameW(NULL, chemin, MAX_PATH);
    if (n == 0 || n >= MAX_PATH) return;
    wcscpy(dossier, chemin);
    wchar_t *sep = wcsrchr(dossier, L'\\');
    if (!sep) return;
    *sep = 0;
    swprintf(chemin, MAX_PATH, L"%ls\\Karl.exe", dossier);
    swprintf(ligne, MAX_PATH + 32, L"\"%ls\" --reveil", chemin);
    STARTUPINFOW si; PROCESS_INFORMATION pi;
    ZeroMemory(&si, sizeof(si)); si.cb = sizeof(si);
    ZeroMemory(&pi, sizeof(pi));
    if (CreateProcessW(chemin, ligne, NULL, NULL, FALSE, 0, NULL, dossier, &si, &pi)) {
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
    }
}

int WINAPI wWinMain(HINSTANCE h, HINSTANCE p, PWSTR cmd, int show) {
    (void)h; (void)p; (void)cmd; (void)show;
    // une seule instance
    HANDLE mutex = CreateMutexW(NULL, TRUE, L"Local\\KarlVeille");
    if (mutex && GetLastError() == ERROR_ALREADY_EXISTS) return 0;
    SetPriorityClass(GetCurrentProcess(), IDLE_PRIORITY_CLASS);

    int karl = 0;
    int avant = etat(&karl);   // Dofus déjà lancé au démarrage de la session : on ouvre Karl tout de suite
    if (avant == 1 && !karl) lance_karl();
    for (;;) {
        Sleep(3000);
        int d = etat(&karl);
        if (d < 0) continue;
        if (d == 1 && avant != 1 && !karl) lance_karl();   // Dofus vient de s'ouvrir
        avant = d;
        SetProcessWorkingSetSize(GetCurrentProcess(), (SIZE_T)-1, (SIZE_T)-1); // rend la mémoire inutilisée
    }
}
