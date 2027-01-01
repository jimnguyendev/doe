#include <windows.h>
#include <wincred.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// One entry holds 2560 bytes, so a longer value goes on in entries named "<name> (2)" and so on.
// The comment of the first says how many there are.
enum { PARTS = 4, PART = CRED_MAX_CREDENTIAL_BLOB_SIZE };

static wchar_t *entry_name(const uint8_t *name, size_t n, int part) {
  int k = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, (const char *)name, (int)n, NULL, 0);
  wchar_t *s = k > 0 ? calloc((size_t)k + 8, sizeof *s) : NULL;
  if (!s) return NULL;
  MultiByteToWideChar(CP_UTF8, 0, (const char *)name, (int)n, s, k);
  if (part) memcpy(s + k, (wchar_t[]){ L' ', L'(', (wchar_t)(L'1' + part), L')', 0 }, 5 * sizeof *s);
  return s;
}

static uint32_t drop_from(const uint8_t *name, size_t n, int part) {
  for (; part < PARTS; part++) {
    wchar_t *at = entry_name(name, n, part);
    if (!at) return ERROR_INVALID_PARAMETER;
    DWORD e = CredDeleteW(at, CRED_TYPE_GENERIC, 0) ? 0 : GetLastError();
    free(at);
    if (e && e != ERROR_NOT_FOUND) return e;
  }
  return 0;
}

/// 0, or why Windows refused.
uint32_t dv_drop(const uint8_t *name, size_t n) { return drop_from(name, n, 0); }

uint32_t dv_keep(const uint8_t *name, size_t n, const uint8_t *value, size_t size) {
  int parts = size ? (int)((size + PART - 1) / PART) : 1;
  if (parts > PARTS) return ERROR_BUFFER_OVERFLOW;
  for (int i = parts - 1; i >= 0; i--) {
    wchar_t *at = entry_name(name, n, i), count[2] = { (wchar_t)(L'0' + parts), 0 };
    if (!at) return ERROR_INVALID_PARAMETER;
    size_t from = (size_t)i * PART, len = size - from < PART ? size - from : PART;
    CREDENTIALW c = { .Type = CRED_TYPE_GENERIC, .TargetName = at, .Comment = count, .UserName = L"Doe",
      .CredentialBlobSize = (DWORD)len, .CredentialBlob = (LPBYTE)value + from, .Persist = CRED_PERSIST_LOCAL_MACHINE };
    DWORD e = CredWriteW(&c, 0) ? 0 : GetLastError();
    free(at);
    if (e) return e;
  }
  return drop_from(name, n, parts);
}

/// How many bytes went to `out`, or the error of Windows as a negative number.
int64_t dv_read(const uint8_t *name, size_t n, uint8_t *out, size_t room) {
  size_t all = 0;
  for (int i = 0, parts = 1; i < parts; i++) {
    wchar_t *at = entry_name(name, n, i);
    if (!at) return -ERROR_INVALID_PARAMETER;
    CREDENTIALW *c = NULL;
    DWORD e = CredReadW(at, CRED_TYPE_GENERIC, 0, &c) ? 0 : GetLastError();
    free(at);
    if (e) return i ? -ERROR_INVALID_DATA : -(int64_t)e;
    if (!i && c->Comment && c->Comment[0] > L'1' && c->Comment[0] <= L'0' + PARTS) parts = c->Comment[0] - L'0';
    size_t len = c->CredentialBlobSize;
    if (len <= room - all) { memcpy(out + all, c->CredentialBlob, len); all += len; } else e = ERROR_INSUFFICIENT_BUFFER;
    SecureZeroMemory(c->CredentialBlob, len);
    CredFree(c);
    if (e) return -(int64_t)e;
  }
  return (int64_t)all;
}
