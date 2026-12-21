/**
 * main.cpp - Win32 WavePlayer (MFC + waveOut + AudioWorklet) in WebAssembly
 *
 * Streams double-buffered 16-bit stereo PCM via Win32 waveOutOpen / waveOutWrite
 * and MM_WOM_DONE into win32-svelte's Web Audio AudioWorkletProcessor.
 * Supports built-in C++ DSP synth tracks AND RIFF/WAVE .wav Open/Export (JSPI).
 */

#include "afxwin.h"
#include <commctrl.h>

typedef unsigned char  u8;
typedef unsigned short u16;
typedef unsigned int   u32;
typedef short          i16;

static const int SAMPLE_RATE   = 44100;
static const int BUF_FRAMES    = 2048; // ~46 ms per worklet buffer
static const int NUM_BUFS      = 2;
static const int MAX_WAV_BYTES = 2 * 1024 * 1024; // 2 MB max loaded WAV

// Control & Menu IDs
enum {
    IDC_BTN_PLAY    = 5001,
    IDC_BTN_PAUSE   = 5002,
    IDC_BTN_STOP    = 5003,
    IDC_BTN_PREV    = 5004,
    IDC_BTN_NEXT    = 5005,
    IDC_BTN_OPEN    = 5006,
    IDC_BTN_VIS     = 5007,
    IDC_CHK_LPF     = 5008,
    IDC_SLIDER_VOL  = 5009,

    IDM_FILE_OPEN   = 5101,
    IDM_FILE_EXPORT = 5102,
    IDM_FILE_EXIT   = 5103,
    IDM_PLAY_PLAY   = 5110,
    IDM_PLAY_PAUSE  = 5111,
    IDM_PLAY_STOP   = 5112,
    IDM_PLAY_PREV   = 5113,
    IDM_PLAY_NEXT   = 5114,
    IDM_VIEW_VIS    = 5120,
    IDM_HELP_ABOUT  = 5130
};

static const int BUILTIN_TRACKS = 4;
static const char* kTrackNames[BUILTIN_TRACKS] = {
    "01. Synthwave Arpeggio (120 BPM)",
    "02. Win98 Ambient Pad (Cmaj9)",
    "03. 8-Bit Chiptune Lead (140 BPM)",
    "04. Pure 440 Hz Stereo Sine"
};

// Static PCM double buffers + loaded WAV storage (BSS)
static i16     g_pcmBuf[NUM_BUFS][BUF_FRAMES * 2];
static WAVEHDR g_waveHdr[NUM_BUFS];
static u8      g_wavFileBuf[MAX_WAV_BYTES];

// ============================================================================
// Lightweight Freestanding DSP Math
// ============================================================================

static const float kTwoPi = 6.28318530718f;

// Fast accurate sine approximation in [-pi, pi]
static float fast_sin(float phase01) {
    float p = phase01 - (int)phase01;
    if (p < 0.0f) p += 1.0f;
    float x = p * kTwoPi - 3.14159265359f;
    const float B = 1.27323954474f;
    const float C = -0.40528473456f;
    float y = B * x + C * x * (x < 0.0f ? -x : x);
    return 0.225f * (y * (y < 0.0f ? -y : y) - y) + y;
}

static float osc_saw(float phase01) {
    float p = phase01 - (int)phase01;
    if (p < 0.0f) p += 1.0f;
    return 2.0f * p - 1.0f;
}

static float osc_square(float phase01, float duty = 0.5f) {
    float p = phase01 - (int)phase01;
    if (p < 0.0f) p += 1.0f;
    return p < duty ? 1.0f : -1.0f;
}

static float osc_tri(float phase01) {
    float p = phase01 - (int)phase01;
    if (p < 0.0f) p += 1.0f;
    return p < 0.5f ? (4.0f * p - 1.0f) : (3.0f - 4.0f * p);
}

static float midi_to_hz(int note) {
    // Table of semitone ratios from C3 (MIDI 48 = 130.8128 Hz)
    static const float kSemi[12] = {
        1.0f, 1.059463f, 1.122462f, 1.189207f, 1.259921f, 1.334840f,
        1.414214f, 1.498307f, 1.587401f, 1.681793f, 1.781797f, 1.887749f
    };
    int diff = note - 48;
    int oct = diff >= 0 ? (diff / 12) : ((diff - 11) / 12);
    int semi = diff - oct * 12;
    float hz = 130.8128f * kSemi[semi];
    while (oct > 0) { hz *= 2.0f; oct--; }
    while (oct < 0) { hz *= 0.5f; oct++; }
    return hz;
}

static char* append_str(char* p, const char* s) {
    while (s && *s) *p++ = *s++;
    *p = '\0';
    return p;
}

static char* append_2d(char* p, int v) {
    if (v < 0) v = 0;
    *p++ = (char)('0' + ((v / 10) % 10));
    *p++ = (char)('0' + (v % 10));
    *p = '\0';
    return p;
}

static int str_len(const char* s) {
    int n = 0;
    while (s && s[n]) n++;
    return n;
}

static void str_copy(char* dst, const char* src, int maxLen) {
    int i = 0;
    while (src && src[i] && i < maxLen - 1) { dst[i] = src[i]; i++; }
    dst[i] = '\0';
}

static void FillSolid(CDC& dc, int x, int y, int w, int h, COLORREF c) {
    if (w <= 0 || h <= 0) return;
    RECT r = { x, y, x + w, y + h };
    HBRUSH br = CreateSolidBrush(c);
    dc.FillRect(&r, br);
    DeleteObject(br);
}

// ============================================================================
// Main WavePlayer MFC Frame Window
// ============================================================================

class CWavePlayerWnd : public CFrameWnd {
public:
    HWAVEOUT m_hWaveOut;
    HWND     m_hSliderVol;
    HWND     m_hChkLpf;

    BOOL  m_playing;
    BOOL  m_paused;
    BOOL  m_spectrumMode;
    BOOL  m_lpfEnabled;
    int   m_trackIdx; // 0..3 built-in, 4 = loaded WAV
    int   m_volume;   // 0..100
    u32   m_samplePos;
    float m_phaseA, m_phaseB, m_phaseC, m_phaseBass;
    float m_lpfL, m_lpfR;
    u32   m_rng;

    // Loaded RIFF/WAVE metadata
    BOOL m_hasWav;
    char m_wavTitle[64];
    u32  m_wavDataOffset;
    u32  m_wavDataBytes;
    u32  m_wavSampleRate;
    u16  m_wavChannels;
    u16  m_wavBits;

    // Visualization snapshot
    float m_scope[128];
    float m_bands[16];
    char  m_statusText[96];

    CWavePlayerWnd() {
        m_hWaveOut = 0;
        m_hSliderVol = 0;
        m_hChkLpf = 0;
        m_playing = FALSE;
        m_paused = FALSE;
        m_spectrumMode = FALSE;
        m_lpfEnabled = FALSE;
        m_trackIdx = 0;
        m_volume = 75;
        m_samplePos = 0;
        m_phaseA = m_phaseB = m_phaseC = m_phaseBass = 0.0f;
        m_lpfL = m_lpfR = 0.0f;
        m_rng = 0xACE1u;

        m_hasWav = FALSE;
        m_wavTitle[0] = '\0';
        m_wavDataOffset = 0;
        m_wavDataBytes = 0;
        m_wavSampleRate = SAMPLE_RATE;
        m_wavChannels = 2;
        m_wavBits = 16;

        for (int i = 0; i < 128; i++) m_scope[i] = 0.0f;
        for (int i = 0; i < 16; i++) m_bands[i] = 0.0f;
        str_copy(m_statusText, "Ready (AudioWorklet + waveOut)", sizeof(m_statusText));
    }

    virtual const char* GetRuntimeClass() const override { return "CWavePlayerWnd"; }

    const char* CurrentTrackTitle() const {
        if (m_trackIdx == BUILTIN_TRACKS && m_hasWav) return m_wavTitle;
        return kTrackNames[m_trackIdx % BUILTIN_TRACKS];
    }

    // ------------------------------------------------------------------------
    // Real-time PCM Generator / WAV Streamer
    // ------------------------------------------------------------------------

    void RenderBuffer(i16* dst, int frames) {
        const float vol = (float)m_volume / 100.0f;
        const float invSr = 1.0f / (float)SAMPLE_RATE;

        // Synthwave Arp & Chiptune note patterns
        static const int kArpNotes[16] = { 48, 55, 60, 64, 67, 64, 60, 55, 45, 52, 57, 60, 64, 60, 57, 52 };
        static const int kChipLead[16] = { 72, 76, 79, 84, 79, 76, 74, 71, 69, 72, 76, 81, 79, 76, 74, 72 };
        static const int kChipBass[4]  = { 48, 43, 45, 41 };
        static const int kPadChords[4][3] = {
            { 48, 55, 64 }, // Cmaj
            { 45, 52, 60 }, // Am
            { 41, 48, 57 }, // Fmaj
            { 43, 50, 59 }  // Gmaj
        };

        for (int i = 0; i < frames; i++) {
            float l = 0.0f, r = 0.0f;
            u32 s = m_samplePos++;

            if (m_trackIdx == BUILTIN_TRACKS && m_hasWav && m_wavDataBytes > 0) {
                // Stream loaded RIFF/WAVE PCM with simple ratio stepping
                int frameBytes = (int)(m_wavChannels * (m_wavBits / 8));
                u32 totalSrcFrames = frameBytes > 0 ? (m_wavDataBytes / (u32)frameBytes) : 1;
                u32 srcIdx = (u32)(((unsigned long long)s * m_wavSampleRate) / SAMPLE_RATE) % totalSrcFrames;
                const u8* p = g_wavFileBuf + m_wavDataOffset + srcIdx * (u32)frameBytes;
                if (m_wavBits == 8) {
                    l = ((float)p[0] - 128.0f) / 128.0f;
                    r = (m_wavChannels >= 2) ? (((float)p[1] - 128.0f) / 128.0f) : l;
                } else {
                    l = (float)(*(const i16*)(p)) / 32768.0f;
                    r = (m_wavChannels >= 2) ? ((float)(*(const i16*)(p + 2)) / 32768.0f) : l;
                }
            } else if (m_trackIdx == 0) {
                // 01. Synthwave Arpeggio (120 BPM = 8 steps/sec)
                int stepLen = SAMPLE_RATE / 8;
                int step = (int)((s / (u32)stepLen) % 16);
                float env = 1.0f - (float)(s % (u32)stepLen) / (float)stepLen;
                env = env * env;
                float hz = midi_to_hz(kArpNotes[step]);
                m_phaseA += hz * invSr;
                m_phaseB += (hz * 1.004f) * invSr;
                m_phaseBass += midi_to_hz(step < 8 ? 36 : 33) * invSr;
                float leadL = osc_saw(m_phaseA) * env * 0.35f;
                float leadR = osc_saw(m_phaseB) * env * 0.35f;
                float bass  = osc_tri(m_phaseBass) * 0.30f;
                l = leadL + bass;
                r = leadR + bass;
            } else if (m_trackIdx == 1) {
                // 02. Win98 Ambient Pad
                int chordIdx = (int)((s / (u32)(SAMPLE_RATE * 2)) % 4);
                m_phaseA += midi_to_hz(kPadChords[chordIdx][0]) * invSr;
                m_phaseB += midi_to_hz(kPadChords[chordIdx][1]) * invSr;
                m_phaseC += midi_to_hz(kPadChords[chordIdx][2]) * invSr;
                m_phaseBass += (midi_to_hz(kPadChords[chordIdx][2]) * 1.005f) * invSr;
                float v1 = fast_sin(m_phaseA) * 0.25f;
                float v2 = osc_tri(m_phaseB) * 0.22f;
                float v3 = fast_sin(m_phaseC) * 0.22f;
                float v4 = fast_sin(m_phaseBass) * 0.20f;
                l = v1 + v2 + v3;
                r = v1 + v2 + v4;
            } else if (m_trackIdx == 2) {
                // 03. 8-Bit Chiptune Lead (140 BPM)
                int stepLen = SAMPLE_RATE / 9;
                int step = (int)((s / (u32)stepLen) % 16);
                float env = 1.0f - (float)(s % (u32)stepLen) / (float)stepLen;
                m_phaseA += midi_to_hz(kChipLead[step]) * invSr;
                m_phaseBass += midi_to_hz(kChipBass[step / 4]) * invSr;
                float lead = osc_square(m_phaseA, 0.25f) * (0.15f + 0.25f * env);
                float bass = osc_tri(m_phaseBass) * 0.30f;
                float perc = 0.0f;
                if ((step % 4 == 2) && (s % (u32)stepLen) < 700) {
                    m_rng = m_rng * 1664525u + 1013904223u;
                    perc = (((float)((m_rng >> 16) & 0xFFFF) / 32768.0f) - 1.0f) * 0.22f;
                }
                l = lead * 0.9f + bass + perc;
                r = lead * 1.1f + bass - perc * 0.5f;
            } else {
                // 04. Pure 440 Hz Stereo Sine
                m_phaseA += 440.0f * invSr;
                l = r = fast_sin(m_phaseA) * 0.45f;
            }

            // Optional 1-pole warm low-pass filter
            if (m_lpfEnabled) {
                m_lpfL += 0.14f * (l - m_lpfL);
                m_lpfR += 0.14f * (r - m_lpfR);
                l = m_lpfL;
                r = m_lpfR;
            }

            l *= vol;
            r *= vol;
            if (l > 0.98f) l = 0.98f; else if (l < -0.98f) l = -0.98f;
            if (r > 0.98f) r = 0.98f; else if (r < -0.98f) r = -0.98f;

            dst[i * 2 + 0] = (i16)(l * 32767.0f);
            dst[i * 2 + 1] = (i16)(r * 32767.0f);
        }

        // Update oscilloscope & 16-band energy bars from rendered PCM
        int stride = frames / 128;
        if (stride < 1) stride = 1;
        for (int i = 0; i < 128; i++) {
            m_scope[i] = (float)dst[(i * stride) * 2] / 32768.0f;
        }
        int bandSpan = frames / 16;
        for (int b = 0; b < 16; b++) {
            float acc = 0.0f;
            int step = (b + 1);
            for (int k = 0; k < bandSpan; k += step) {
                float v = (float)dst[(b * bandSpan + k) * 2] / 32768.0f;
                if (v < 0.0f) v = -v;
                acc += v;
            }
            float avg = (acc * (float)step) / (float)bandSpan;
            float scaled = avg * (1.8f + (float)(b % 5) * 0.25f);
            if (scaled > 1.0f) scaled = 1.0f;
            m_bands[b] = m_bands[b] * 0.55f + scaled * 0.45f;
        }
    }

    // ------------------------------------------------------------------------
    // Win32 waveOut Streaming Control
    // ------------------------------------------------------------------------

    void StartPlayback() {
        if (m_playing && m_paused && m_hWaveOut) {
            m_paused = FALSE;
            waveOutRestart(m_hWaveOut);
            str_copy(m_statusText, "Playing (AudioWorklet)", sizeof(m_statusText));
            Invalidate(FALSE);
            return;
        }
        if (m_playing) return;

        WAVEFORMATEX wfx;
        ZeroMemory(&wfx, sizeof(wfx));
        wfx.wFormatTag      = WAVE_FORMAT_PCM;
        wfx.nChannels       = 2;
        wfx.nSamplesPerSec  = SAMPLE_RATE;
        wfx.wBitsPerSample  = 16;
        wfx.nBlockAlign     = 4;
        wfx.nAvgBytesPerSec = SAMPLE_RATE * 4;

        if (waveOutOpen(&m_hWaveOut, WAVE_MAPPER, &wfx, (DWORD_PTR)m_hWnd, 0, CALLBACK_WINDOW) != MMSYSERR_NOERROR) {
            str_copy(m_statusText, "waveOutOpen failed", sizeof(m_statusText));
            Invalidate(FALSE);
            return;
        }

        m_playing = TRUE;
        m_paused = FALSE;
        for (int i = 0; i < NUM_BUFS; i++) {
            ZeroMemory(&g_waveHdr[i], sizeof(WAVEHDR));
            g_waveHdr[i].lpData = (LPSTR)g_pcmBuf[i];
            g_waveHdr[i].dwBufferLength = (DWORD)(BUF_FRAMES * 2 * sizeof(i16));
            g_waveHdr[i].dwUser = (DWORD_PTR)i;
            waveOutPrepareHeader(m_hWaveOut, &g_waveHdr[i], sizeof(WAVEHDR));
            RenderBuffer(g_pcmBuf[i], BUF_FRAMES);
            waveOutWrite(m_hWaveOut, &g_waveHdr[i], sizeof(WAVEHDR));
        }

        str_copy(m_statusText, "Playing (AudioWorklet)", sizeof(m_statusText));
        Invalidate(FALSE);
    }

    void PausePlayback() {
        if (!m_playing || !m_hWaveOut) return;
        if (!m_paused) {
            m_paused = TRUE;
            waveOutPause(m_hWaveOut);
            str_copy(m_statusText, "Paused", sizeof(m_statusText));
        } else {
            m_paused = FALSE;
            waveOutRestart(m_hWaveOut);
            str_copy(m_statusText, "Playing (AudioWorklet)", sizeof(m_statusText));
        }
        Invalidate(FALSE);
    }

    void StopPlayback() {
        if (!m_playing && !m_hWaveOut) return;
        m_playing = FALSE;
        m_paused = FALSE;
        m_samplePos = 0;
        if (m_hWaveOut) {
            waveOutReset(m_hWaveOut);
            for (int i = 0; i < NUM_BUFS; i++) {
                waveOutUnprepareHeader(m_hWaveOut, &g_waveHdr[i], sizeof(WAVEHDR));
            }
            waveOutClose(m_hWaveOut);
            m_hWaveOut = 0;
        }
        for (int i = 0; i < 128; i++) m_scope[i] = 0.0f;
        for (int i = 0; i < 16; i++) m_bands[i] = 0.0f;
        str_copy(m_statusText, "Stopped", sizeof(m_statusText));
        Invalidate(FALSE);
    }

    void SwitchTrack(int delta) {
        int total = BUILTIN_TRACKS + (m_hasWav ? 1 : 0);
        m_trackIdx = (m_trackIdx + delta + total) % total;
        m_samplePos = 0;
        m_phaseA = m_phaseB = m_phaseC = m_phaseBass = 0.0f;
        Invalidate(FALSE);
    }

    // ------------------------------------------------------------------------
    // RIFF/WAVE Open & Export (Zero-rewrite synchronous JSPI dialogs)
    // ------------------------------------------------------------------------

    void OnOpenWav() {
        OPENFILENAMEA ofn;
        ZeroMemory(&ofn, sizeof(ofn));
        char pathBuf[260] = "";
        static const char kFilter[] = "WAV Audio (*.wav)\0*.wav\0All Files (*.*)\0*.*\0";
        ofn.lStructSize     = sizeof(ofn);
        ofn.hwndOwner       = m_hWnd;
        ofn.lpstrFilter     = kFilter;
        ofn.lpstrFile       = pathBuf;
        ofn.nMaxFile        = sizeof(pathBuf);
        ofn.lpstrInitialDir = "C:\\My Documents";
        ofn.lpstrTitle      = "Open WAV Audio";
        ofn.lpstrDefExt     = "wav";
        if (!GetOpenFileNameA(&ofn) || !pathBuf[0]) return;

        HANDLE hFile = CreateFileA(pathBuf, 0x80000000, 1, NULL, 3 /* OPEN_EXISTING */, 0x80, NULL);
        if (!hFile || hFile == (HANDLE)-1) return;
        DWORD bytesRead = 0;
        ReadFile(hFile, g_wavFileBuf, sizeof(g_wavFileBuf), &bytesRead, NULL);
        CloseHandle(hFile);

        if (bytesRead < 44 || g_wavFileBuf[0] != 'R' || g_wavFileBuf[1] != 'I' ||
            g_wavFileBuf[2] != 'F' || g_wavFileBuf[3] != 'F' ||
            g_wavFileBuf[8] != 'W' || g_wavFileBuf[9] != 'A' ||
            g_wavFileBuf[10] != 'V' || g_wavFileBuf[11] != 'E') {
            str_copy(m_statusText, "Invalid RIFF/WAVE file", sizeof(m_statusText));
            Invalidate(FALSE);
            return;
        }

        u32 pos = 12;
        u16 ch = 2, bits = 16;
        u32 sr = SAMPLE_RATE, dataOff = 0, dataLen = 0;
        while (pos + 8 <= bytesRead) {
            u32 id = *(u32*)(g_wavFileBuf + pos);
            u32 sz = *(u32*)(g_wavFileBuf + pos + 4);
            if (id == 0x20746d66 /* "fmt " */ && pos + 24 <= bytesRead) {
                ch   = *(u16*)(g_wavFileBuf + pos + 10);
                sr   = *(u32*)(g_wavFileBuf + pos + 12);
                bits = *(u16*)(g_wavFileBuf + pos + 22);
            } else if (id == 0x61746164 /* "data" */) {
                dataOff = pos + 8;
                dataLen = (dataOff + sz <= bytesRead) ? sz : (bytesRead - dataOff);
                break;
            }
            pos += 8 + ((sz + 1) & ~1u);
        }

        if (!dataOff || !dataLen) return;
        m_hasWav = TRUE;
        m_wavDataOffset = dataOff;
        m_wavDataBytes  = dataLen;
        m_wavSampleRate = sr ? sr : SAMPLE_RATE;
        m_wavChannels   = ch ? ch : 2;
        m_wavBits       = (bits == 8) ? 8 : 16;

        const char* base = pathBuf;
        for (const char* p = pathBuf; *p; p++) if (*p == '\\' || *p == '/') base = p + 1;
        str_copy(m_wavTitle, base, sizeof(m_wavTitle));
        m_trackIdx = BUILTIN_TRACKS;
        m_samplePos = 0;
        if (!m_playing) StartPlayback();
        else Invalidate(FALSE);
    }

    void OnExportWav() {
        OPENFILENAMEA ofn;
        ZeroMemory(&ofn, sizeof(ofn));
        char pathBuf[260] = "synth_track.wav";
        static const char kFilter[] = "WAV Audio (*.wav)\0*.wav\0All Files (*.*)\0*.*\0";
        ofn.lStructSize     = sizeof(ofn);
        ofn.hwndOwner       = m_hWnd;
        ofn.lpstrFilter     = kFilter;
        ofn.lpstrFile       = pathBuf;
        ofn.nMaxFile        = sizeof(pathBuf);
        ofn.lpstrInitialDir = "C:\\My Documents";
        ofn.lpstrTitle      = "Export Synth Track as WAV";
        ofn.lpstrDefExt     = "wav";
        if (!GetSaveFileNameA(&ofn) || !pathBuf[0]) return;

        // Render 2 seconds of stereo 16-bit PCM into g_wavFileBuf
        const u32 exportFrames = SAMPLE_RATE * 2;
        const u32 dataBytes = exportFrames * 4;
        const u32 fileBytes = 44 + dataBytes;
        u8* p = g_wavFileBuf;
        p[0]='R'; p[1]='I'; p[2]='F'; p[3]='F';
        *(u32*)(p + 4)  = fileBytes - 8;
        p[8]='W'; p[9]='A'; p[10]='V'; p[11]='E';
        p[12]='f'; p[13]='m'; p[14]='t'; p[15]=' ';
        *(u32*)(p + 16) = 16;
        *(u16*)(p + 20) = 1; // PCM
        *(u16*)(p + 22) = 2; // Stereo
        *(u32*)(p + 24) = SAMPLE_RATE;
        *(u32*)(p + 28) = SAMPLE_RATE * 4;
        *(u16*)(p + 32) = 4;
        *(u16*)(p + 34) = 16;
        p[36]='d'; p[37]='a'; p[38]='t'; p[39]='a';
        *(u32*)(p + 40) = dataBytes;

        u32 savedPos = m_samplePos;
        m_samplePos = 0;
        RenderBuffer((i16*)(p + 44), (int)exportFrames);
        m_samplePos = savedPos;

        HANDLE hFile = CreateFileA(pathBuf, 0x40000000, 0, NULL, 2 /* CREATE_ALWAYS */, 0x80, NULL);
        if (hFile && hFile != (HANDLE)-1) {
            DWORD written = 0;
            WriteFile(hFile, g_wavFileBuf, fileBytes, &written, NULL);
            CloseHandle(hFile);
            str_copy(m_statusText, "Exported 16-bit WAV", sizeof(m_statusText));
            Invalidate(FALSE);
        }
    }

    // ------------------------------------------------------------------------
    // MFC Lifecycle, UI Painting & Messages
    // ------------------------------------------------------------------------

    void BuildMenu() {
        HMENU hMenu = CreateMenu();
        HMENU hFile = CreatePopupMenu();
        AppendMenuA(hFile, MF_STRING, IDM_FILE_OPEN,   "&Open WAV...");
        AppendMenuA(hFile, MF_STRING, IDM_FILE_EXPORT, "&Export Track as WAV...");
        AppendMenuA(hFile, MF_SEPARATOR, 0, "");
        AppendMenuA(hFile, MF_STRING, IDM_FILE_EXIT,   "E&xit");
        AppendMenuA(hMenu, MF_POPUP, (UINT_PTR)hFile, "&File");

        HMENU hPlay = CreatePopupMenu();
        AppendMenuA(hPlay, MF_STRING, IDM_PLAY_PLAY,  "&Play");
        AppendMenuA(hPlay, MF_STRING, IDM_PLAY_PAUSE, "P&ause");
        AppendMenuA(hPlay, MF_STRING, IDM_PLAY_STOP,  "&Stop");
        AppendMenuA(hPlay, MF_SEPARATOR, 0, "");
        AppendMenuA(hPlay, MF_STRING, IDM_PLAY_PREV,  "P&revious Track");
        AppendMenuA(hPlay, MF_STRING, IDM_PLAY_NEXT,  "&Next Track");
        AppendMenuA(hMenu, MF_POPUP, (UINT_PTR)hPlay, "&Playback");

        HMENU hView = CreatePopupMenu();
        AppendMenuA(hView, MF_STRING, IDM_VIEW_VIS, "Toggle &Oscilloscope / Spectrum");
        AppendMenuA(hMenu, MF_POPUP, (UINT_PTR)hView, "&View");

        HMENU hHelp = CreatePopupMenu();
        AppendMenuA(hHelp, MF_STRING, IDM_HELP_ABOUT, "&About WavePlayer");
        AppendMenuA(hMenu, MF_POPUP, (UINT_PTR)hHelp, "&Help");
        ::SetMenu(m_hWnd, hMenu);
    }

    virtual int OnCreate(LPCREATESTRUCT) override {
        BuildMenu();

        // Transport bar
        CreateWindowExA(0, "BUTTON", "|<",       WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 10, 126, 36, 24, m_hWnd, (HMENU)IDC_BTN_PREV,  NULL, NULL);
        CreateWindowExA(0, "BUTTON", "Play",     WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 50, 126, 54, 24, m_hWnd, (HMENU)IDC_BTN_PLAY,  NULL, NULL);
        CreateWindowExA(0, "BUTTON", "Pause",    WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 108, 126, 54, 24, m_hWnd, (HMENU)IDC_BTN_PAUSE, NULL, NULL);
        CreateWindowExA(0, "BUTTON", "Stop",     WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 166, 126, 50, 24, m_hWnd, (HMENU)IDC_BTN_STOP,  NULL, NULL);
        CreateWindowExA(0, "BUTTON", ">|",       WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 220, 126, 36, 24, m_hWnd, (HMENU)IDC_BTN_NEXT,  NULL, NULL);
        CreateWindowExA(0, "BUTTON", "Open WAV", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 264, 126, 68, 24, m_hWnd, (HMENU)IDC_BTN_OPEN,  NULL, NULL);
        CreateWindowExA(0, "BUTTON", "Vis",      WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 336, 126, 48, 24, m_hWnd, (HMENU)IDC_BTN_VIS,   NULL, NULL);

        // Volume slider & LPF filter checkbox
        CreateWindowExA(0, "STATIC", "Volume:", WS_CHILD | WS_VISIBLE, 10, 164, 48, 18, m_hWnd, NULL, NULL, NULL);
        m_hSliderVol = CreateWindowExA(
            0, TRACKBAR_CLASS, "",
            WS_CHILD | WS_VISIBLE | TBS_HORZ,
            60, 160, 195, 24, m_hWnd, (HMENU)IDC_SLIDER_VOL, NULL, NULL
        );
        ::SendMessageA(m_hSliderVol, TBM_SETRANGE, TRUE, MAKELPARAM(0, 100));
        ::SendMessageA(m_hSliderVol, TBM_SETPOS, TRUE, m_volume);

        m_hChkLpf = CreateWindowExA(
            0, "BUTTON", "Warm LPF",
            WS_CHILD | WS_VISIBLE | BS_AUTOCHECKBOX,
            268, 162, 110, 20, m_hWnd, (HMENU)IDC_CHK_LPF, NULL, NULL
        );

        return 0;
    }

    virtual void OnPaint() override {
        CPaintDC dc(this);
        RECT cr;
        GetClientRect(&cr);
        FillSolid(dc, 0, 0, cr.right, cr.bottom, RGB(192, 192, 192));

        // Retro Winamp LCD Display Panel
        int lx = 10, ly = 10, lw = 374, lh = 106;
        FillSolid(dc, lx, ly, lw, lh, RGB(8, 20, 14));
        CPen borderPen(PS_SOLID, 1, RGB(64, 96, 72));
        dc.SelectObject(&borderPen);
        dc.SelectStockObject(NULL_BRUSH);
        dc.Rectangle(lx, ly, lx + lw, ly + lh);

        // Track title + MM:SS timer
        dc.SetBkMode(TRANSPARENT);
        dc.SetTextColor(RGB(0, 255, 110));
        const char* title = CurrentTrackTitle();
        dc.TextOut(lx + 8, ly + 6, title, str_len(title));

        u32 secs = m_samplePos / SAMPLE_RATE;
        char tbuf[16];
        char* tp = append_2d(tbuf, (int)(secs / 60));
        *tp++ = ':';
        append_2d(tp, (int)(secs % 60));
        dc.SetTextColor(RGB(140, 255, 180));
        dc.TextOut(lx + lw - 44, ly + 6, tbuf, str_len(tbuf));

        // Visualizer viewport (Oscilloscope or 16-Band Spectrum)
        int vx = lx + 8, vy = ly + 26, vw = lw - 16, vh = 56;
        FillSolid(dc, vx, vy, vw, vh, RGB(4, 12, 8));
        FillSolid(dc, vx, vy + vh / 2, vw, 1, RGB(16, 48, 28));

        if (!m_spectrumMode) {
            CPen wavePen(PS_SOLID, 2, RGB(0, 255, 110));
            dc.SelectObject(&wavePen);
            for (int i = 0; i < 128; i++) {
                int px = vx + (i * vw) / 127;
                int py = vy + vh / 2 - (int)(m_scope[i] * (float)(vh / 2 - 3));
                if (i == 0) dc.MoveTo(px, py);
                else dc.LineTo(px, py);
            }
        } else {
            int barW = vw / 16;
            for (int b = 0; b < 16; b++) {
                int bh = (int)(m_bands[b] * (float)(vh - 4));
                if (bh < 2 && m_playing) bh = 2;
                COLORREF col = (bh > vh * 2 / 3) ? RGB(255, 220, 40) : RGB(0, 235, 110);
                FillSolid(dc, vx + b * barW + 2, vy + vh - bh - 1, barW - 4, bh, col);
            }
        }

        // Bottom LCD info line
        dc.SetTextColor(RGB(100, 210, 140));
        dc.TextOut(lx + 8, ly + lh - 18, m_statusText, str_len(m_statusText));
        const char* fmtStr = m_spectrumMode ? "44.1kHz 16b | SPEC" : "44.1kHz 16b | SCOPE";
        dc.TextOut(lx + lw - 132, ly + lh - 18, fmtStr, str_len(fmtStr));
    }

    virtual void OnHScroll(UINT, UINT, CScrollBar*) override {
        if (m_hSliderVol) {
            int pos = (int)::SendMessageA(m_hSliderVol, TBM_GETPOS, 0, 0);
            if (pos >= 0 && pos <= 100) m_volume = pos;
        }
    }

    virtual BOOL OnCommand(WPARAM wParam, LPARAM) override {
        switch (LOWORD(wParam)) {
        case IDC_BTN_PLAY:
        case IDM_PLAY_PLAY:  StartPlayback(); return TRUE;
        case IDC_BTN_PAUSE:
        case IDM_PLAY_PAUSE: PausePlayback(); return TRUE;
        case IDC_BTN_STOP:
        case IDM_PLAY_STOP:  StopPlayback(); return TRUE;
        case IDC_BTN_PREV:
        case IDM_PLAY_PREV:  SwitchTrack(-1); return TRUE;
        case IDC_BTN_NEXT:
        case IDM_PLAY_NEXT:  SwitchTrack(1); return TRUE;
        case IDC_BTN_OPEN:
        case IDM_FILE_OPEN:  OnOpenWav(); return TRUE;
        case IDM_FILE_EXPORT: OnExportWav(); return TRUE;
        case IDC_BTN_VIS:
        case IDM_VIEW_VIS:   m_spectrumMode = !m_spectrumMode; Invalidate(FALSE); return TRUE;
        case IDC_CHK_LPF:
            m_lpfEnabled = (::SendMessageA(m_hChkLpf, BM_GETCHECK, 0, 0) == 1);
            return TRUE;
        case IDM_FILE_EXIT:  ::DestroyWindow(m_hWnd); return TRUE;
        case IDM_HELP_ABOUT:
            ::MessageBoxA(
                m_hWnd,
                "Win32 WavePlayer (MFC + waveOut + AudioWorklet)\n\n"
                "Streams double-buffered 16-bit 44.1 kHz stereo PCM through Win32\n"
                "waveOutWrite / MM_WOM_DONE into a Web Audio AudioWorkletProcessor.",
                "About WavePlayer",
                MB_OK | MB_ICONINFORMATION
            );
            return TRUE;
        }
        return FALSE;
    }

    virtual LRESULT WindowProc(UINT message, WPARAM wParam, LPARAM lParam) override {
        if (message == MM_WOM_DONE) {
            if (m_playing && !m_paused && m_hWaveOut && lParam) {
                WAVEHDR* pwh = (WAVEHDR*)lParam;
                int idx = (int)pwh->dwUser;
                if (idx >= 0 && idx < NUM_BUFS) {
                    RenderBuffer(g_pcmBuf[idx], BUF_FRAMES);
                    waveOutWrite(m_hWaveOut, pwh, sizeof(WAVEHDR));
                    Invalidate(FALSE);
                }
            }
            return 0;
        }
        if (message == WM_DESTROY) {
            StopPlayback();
            PostQuitMessage(0);
            return 0;
        }
        return CFrameWnd::WindowProc(message, wParam, lParam);
    }

    DECLARE_MESSAGE_MAP()
};

BEGIN_MESSAGE_MAP(CWavePlayerWnd, CFrameWnd)
    ON_WM_CREATE()
    ON_WM_PAINT()
    ON_WM_HSCROLL()
END_MESSAGE_MAP()

class CWavePlayerApp : public CWinApp {
public:
    CWavePlayerWnd m_frame;
    CWavePlayerApp() : CWinApp("WavePlayer") {}

    virtual BOOL InitInstance() override {
        WNDCLASSA wc;
        ZeroMemory(&wc, sizeof(wc));
        wc.style         = CS_HREDRAW | CS_VREDRAW;
        wc.lpfnWndProc   = AfxWndProc;
        wc.hInstance     = GetModuleHandleA(0);
        wc.hCursor       = ::LoadCursorA(0, (LPCSTR)32512);
        wc.hbrBackground = (HBRUSH)GetStockObject(LTGRAY_BRUSH);
        wc.lpszClassName = "Win32WavePlayerMfcClass";
        if (!::RegisterClassA(&wc)) return FALSE;

        if (!m_frame.Create(
            "Win32WavePlayerMfcClass",
            "WavePlayer (MFC + AudioWorklet)",
            WS_OVERLAPPEDWINDOW | WS_VISIBLE,
            140, 90, 404, 248
        )) {
            return FALSE;
        }
        m_pMainWnd = &m_frame;
        m_frame.ShowWindow(SW_SHOW);
        m_frame.UpdateWindow();
        return TRUE;
    }
};

static CWavePlayerApp theApp;

extern "C" void __wasm_call_ctors(void);

extern "C" __attribute__((export_name("WinMain")))
int WINAPI WinMain(HINSTANCE, HINSTANCE, LPSTR, int) {
    __wasm_call_ctors();
    if (!theApp.InitInstance()) return 1;
    return 0;
}
