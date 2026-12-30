/**
 * main.cpp - WinAmp 98 (Win32/MFC + waveOut AudioWorklet + 10-Band EQ + Playlist)
 *
 * Classic Winamp 2.x-inspired audio player compiled to wasm32-wasi:
 *  - Double-buffered 44.1 kHz 16-bit stereo PCM via waveOutOpen / waveOutWrite / MM_WOM_DONE
 *  - Real-time 19-band spectrum analyzer (falling peak caps), oscilloscope, and stereo VU
 *  - Draggable volume, stereo balance, seek bar, and 10-band graphic EQ + presets
 *  - Collapsible EQ and Playlist panels with 6 built-in synth tracks + .wav Open/Drop/Export
 */

#include "afxwin.h"

typedef unsigned char  u8;
typedef unsigned short u16;
typedef unsigned int   u32;
typedef short          i16;

static const int SAMPLE_RATE    = 44100;
static const int BUF_FRAMES     = 2048; // ~46 ms per AudioWorklet buffer
static const int NUM_BUFS       = 2;
static const int MAX_WAV_BYTES  = 2 * 1024 * 1024;
static const int MAX_PLAYLIST   = 12;
static const int BUILTIN_COUNT  = 6;
static const int NUM_EQ_BANDS   = 10;
static const int NUM_SPEC_BANDS = 19;

// Layout dimensions
static const int WIN_CLIENT_W   = 352;
static const int DECK_H         = 144;
static const int EQ_H           = 124;
static const int PL_H           = 140;

// Menu / Command IDs
enum {
    IDM_FILE_OPEN       = 6101,
    IDM_FILE_EXPORT     = 6102,
    IDM_FILE_EXIT       = 6103,

    IDM_PLAY_PLAY       = 6110,
    IDM_PLAY_PAUSE      = 6111,
    IDM_PLAY_STOP       = 6112,
    IDM_PLAY_PREV       = 6113,
    IDM_PLAY_NEXT       = 6114,
    IDM_PLAY_SHUFFLE    = 6115,
    IDM_PLAY_REPEAT     = 6116,

    IDM_VIEW_EQ         = 6120,
    IDM_VIEW_PL         = 6121,
    IDM_VIEW_VIS        = 6122,

    IDM_PRESET_BASE     = 6130, // +0..6
    IDM_HELP_ABOUT      = 6150
};

static const int TIMER_UI_ID = 1;

// Static PCM double buffers & loaded WAV buffer (BSS)
static i16     g_pcmBuf[NUM_BUFS][BUF_FRAMES * 2];
static WAVEHDR g_waveHdr[NUM_BUFS];
static u8      g_wavBuf[MAX_WAV_BYTES];

struct TrackEntry {
    char title[72];
    int  durationSec;
    int  builtinId;   // 0..5 for built-in synth, -1 for loaded WAV
    int  kbps;
    u32  wavDataOffset;
    u32  wavDataBytes;
    u32  wavSampleRate;
    u16  wavChannels;
    u16  wavBits;
};

struct EqPreset {
    const char* name;
    int preamp;            // -12..+12
    int bands[NUM_EQ_BANDS]; // -12..+12
};

static const int NUM_PRESETS = 7;
static const EqPreset kEqPresets[NUM_PRESETS] = {
    { "Flat",       0, {  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 } },
    { "Rock",       0, {  5,  3, -2, -3, -1,  2,  5,  6,  6,  6 } },
    { "Techno",     0, {  6,  4,  0, -3, -2,  0,  5,  6,  6,  5 } },
    { "Bass Boost", 1, {  9,  7,  5,  2,  0,  0,  0,  0,  0,  0 } },
    { "Club",       0, {  0,  0,  4,  5,  5,  5,  3,  0,  0,  0 } },
    { "Treble",     0, { -4, -3, -1,  0,  2,  5,  8,  9, 10, 10 } },
    { "Soft",       0, {  3,  1,  0, -2,  0,  2,  4,  5,  6,  7 } }
};

static const char* kEqLabels[NUM_EQ_BANDS] = {
    "60", "170", "310", "600", "1K", "3K", "6K", "12K", "14K", "16K"
};

static const char* kBuiltinTitles[BUILTIN_COUNT] = {
    "DJ Llama - Winamp Intro (Chiptune)",
    "Neon Midnight - Synthwave Drive",
    "Acid 303 - Warehouse Techno",
    "Sunset Rhodes - Lo-Fi Chill",
    "Cyber Arcade - Eurodance 98",
    "Ambient 98 - Deep Space Pad"
};

static const int kBuiltinDurations[BUILTIN_COUNT] = {
    88, 124, 140, 112, 106, 150
};

static const int kBuiltinKbps[BUILTIN_COUNT] = {
    128, 192, 320, 192, 256, 160
};

// ============================================================================
// Compact Math & String Helpers
// ============================================================================

static const float kPi    = 3.14159265359f;
static const float kTwoPi = 6.28318530718f;

static float fast_sin(float phase01) {
    float p = phase01 - (int)phase01;
    if (p < 0.0f) p += 1.0f;
    float x = p * kTwoPi - kPi;
    const float B = 1.27323954474f;
    const float C = -0.40528473456f;
    float ax = x < 0.0f ? -x : x;
    float y = B * x + C * x * ax;
    float ay = y < 0.0f ? -y : y;
    return 0.225f * (y * ay - y) + y;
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

static float clampf(float v, float lo, float hi) {
    return v < lo ? lo : (v > hi ? hi : v);
}

static int clampi(int v, int lo, int hi) {
    return v < lo ? lo : (v > hi ? hi : v);
}

static float midi_to_hz(int note) {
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

// Convert -12..+12 dB to linear gain approximation (2^(dB/6))
static float db_to_gain(float db) {
    // 2^(db/6) via simple polynomial in [-2, 2]
    float x = clampf(db / 6.0f, -2.0f, 2.0f);
    // 2^x ~= 1 + 0.6931*x + 0.2402*x^2 + 0.0555*x^3 + 0.0096*x^4
    float x2 = x * x;
    float g = 1.0f + 0.6931f * x + 0.2402f * x2 + 0.0555f * x2 * x + 0.0096f * x2 * x2;
    return g < 0.15f ? 0.15f : g;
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

static char* append_str(char* p, const char* s) {
    while (s && *s) *p++ = *s++;
    *p = '\0';
    return p;
}

static char* append_int(char* p, int v) {
    char tmp[16];
    int n = 0;
    if (v < 0) { *p++ = '-'; v = -v; }
    if (v == 0) tmp[n++] = '0';
    while (v > 0 && n < 15) { tmp[n++] = (char)('0' + (v % 10)); v /= 10; }
    while (n > 0) *p++ = tmp[--n];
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

static void FillSolid(CDC& dc, int x, int y, int w, int h, COLORREF c) {
    if (w <= 0 || h <= 0) return;
    RECT r = { x, y, x + w, y + h };
    HBRUSH br = CreateSolidBrush(c);
    dc.FillRect(&r, br);
    DeleteObject(br);
}

static void DrawBevel(CDC& dc, int x, int y, int w, int h, COLORREF hi, COLORREF lo) {
    FillSolid(dc, x, y, w, 1, hi);
    FillSolid(dc, x, y, 1, h, hi);
    FillSolid(dc, x, y + h - 1, w, 1, lo);
    FillSolid(dc, x + w - 1, y, 1, h, lo);
}

static void DrawRaisedBox(CDC& dc, int x, int y, int w, int h, COLORREF face) {
    FillSolid(dc, x, y, w, h, face);
    DrawBevel(dc, x, y, w, h, RGB(112, 122, 146), RGB(16, 18, 26));
}

static void DrawSunkenBox(CDC& dc, int x, int y, int w, int h, COLORREF bg) {
    FillSolid(dc, x, y, w, h, bg);
    DrawBevel(dc, x, y, w, h, RGB(12, 14, 20), RGB(86, 94, 118));
}

// Crisp 7-segment Winamp green LED digit (width=11, height=19)
static void DrawLedDigit(CDC& dc, int x, int y, int digit) {
    // bit order: 0=top, 1=top-left, 2=top-right, 3=mid, 4=bot-left, 5=bot-right, 6=bot
    static const u8 kSegs[10] = {
        0x77, // 0
        0x24, // 1
        0x5D, // 2
        0x6D, // 3
        0x2E, // 4
        0x6B, // 5
        0x7B, // 6
        0x25, // 7
        0x7F, // 8
        0x6F  // 9
    };
    u8 mask = (digit >= 0 && digit <= 9) ? kSegs[digit] : 0;
    COLORREF on  = RGB(0, 255, 68);
    COLORREF off = RGB(10, 38, 18);

    FillSolid(dc, x + 2, y + 0, 7, 2, (mask & 0x01) ? on : off); // top
    FillSolid(dc, x + 0, y + 2, 2, 6, (mask & 0x02) ? on : off); // top-left
    FillSolid(dc, x + 9, y + 2, 2, 6, (mask & 0x04) ? on : off); // top-right
    FillSolid(dc, x + 2, y + 8, 7, 2, (mask & 0x08) ? on : off); // middle
    FillSolid(dc, x + 0, y + 10, 2, 6, (mask & 0x10) ? on : off); // bot-left
    FillSolid(dc, x + 9, y + 10, 2, 6, (mask & 0x20) ? on : off); // bot-right
    FillSolid(dc, x + 2, y + 16, 7, 2, (mask & 0x40) ? on : off); // bottom
}

static bool PtInBox(int px, int py, int x, int y, int w, int h) {
    return px >= x && px < x + w && py >= y && py < y + h;
}

// ============================================================================
// Main WinAmp 98 Frame Window
// ============================================================================

enum DragTarget {
    DRAG_NONE = 0,
    DRAG_VOL,
    DRAG_BAL,
    DRAG_SEEK,
    DRAG_PREAMP,
    DRAG_EQ_0 // DRAG_EQ_0 + 0..9
};

class CWinampWnd : public CFrameWnd {
public:
    HWAVEOUT m_hWaveOut;

    // Transport & playback state
    BOOL m_playing;
    BOOL m_paused;
    BOOL m_shuffle;
    BOOL m_repeat;
    BOOL m_showEq;
    BOOL m_showPl;
    BOOL m_eqEnabled;
    int  m_visMode;      // 0=Spectrum, 1=Oscilloscope, 2=Stereo VU
    int  m_presetIdx;
    int  m_volume;       // 0..100
    int  m_balance;      // -100..+100 (0 = center)
    int  m_preamp;       // -12..+12 dB
    int  m_eq[NUM_EQ_BANDS]; // -12..+12 dB

    // Playlist
    TrackEntry m_tracks[MAX_PLAYLIST];
    int  m_trackCount;
    int  m_playingIdx;
    int  m_selectedIdx;

    // DSP oscillators & filter state
    u32   m_samplePos;
    float m_phA, m_phB, m_phC, m_phBass, m_phSub;
    float m_acidFilt;
    float m_lpL, m_lpR, m_hpL, m_hpR;
    u32   m_rng;

    // Live visualizer data
    float m_scope[96];
    float m_spec[NUM_SPEC_BANDS];
    float m_peaks[NUM_SPEC_BANDS];
    float m_vuL, m_vuR;

    // Marquee & UI interaction
    int   m_marqueeOffset;
    int   m_dragTarget;
    int   m_pressedBtn; // 1..6 transport flash
    u32   m_lastClickTick;
    int   m_lastClickRow;
    HFONT m_fontSmall;
    HFONT m_fontMono;
    char  m_statusMsg[64];

    CWinampWnd() {
        m_hWaveOut = 0;
        m_playing = FALSE;
        m_paused = FALSE;
        m_shuffle = FALSE;
        m_repeat = TRUE;
        m_showEq = TRUE;
        m_showPl = TRUE;
        m_eqEnabled = TRUE;
        m_visMode = 0;
        m_presetIdx = 0;
        m_volume = 78;
        m_balance = 0;
        m_preamp = 0;
        for (int i = 0; i < NUM_EQ_BANDS; i++) m_eq[i] = 0;

        m_trackCount = BUILTIN_COUNT;
        for (int i = 0; i < BUILTIN_COUNT; i++) {
            str_copy(m_tracks[i].title, kBuiltinTitles[i], sizeof(m_tracks[i].title));
            m_tracks[i].durationSec = kBuiltinDurations[i];
            m_tracks[i].builtinId = i;
            m_tracks[i].kbps = kBuiltinKbps[i];
            m_tracks[i].wavDataOffset = 0;
            m_tracks[i].wavDataBytes = 0;
            m_tracks[i].wavSampleRate = SAMPLE_RATE;
            m_tracks[i].wavChannels = 2;
            m_tracks[i].wavBits = 16;
        }
        m_playingIdx = 0;
        m_selectedIdx = 0;

        m_samplePos = 0;
        m_phA = m_phB = m_phC = m_phBass = m_phSub = 0.0f;
        m_acidFilt = 0.0f;
        m_lpL = m_lpR = m_hpL = m_hpR = 0.0f;
        m_rng = 0x51A7BEEFu;

        for (int i = 0; i < 96; i++) m_scope[i] = 0.0f;
        for (int i = 0; i < NUM_SPEC_BANDS; i++) { m_spec[i] = 0.0f; m_peaks[i] = 0.0f; }
        m_vuL = m_vuR = 0.0f;

        m_marqueeOffset = 0;
        m_dragTarget = DRAG_NONE;
        m_pressedBtn = 0;
        m_lastClickTick = 0;
        m_lastClickRow = -1;
        m_fontSmall = 0;
        m_fontMono = 0;
        m_statusMsg[0] = '\0';
    }

    virtual const char* GetRuntimeClass() const override { return "CWinampWnd"; }

    int DesiredClientHeight() const {
        return DECK_H + (m_showEq ? EQ_H : 0) + (m_showPl ? PL_H : 0);
    }

    void ResizeToPanels() {
        if (!m_hWnd) return;
        RECT wr;
        GetWindowRect(&wr);
        int h = DesiredClientHeight() + 52; // caption + menu + borders
        ::MoveWindow(m_hWnd, wr.left, wr.top, WIN_CLIENT_W + 10, h, TRUE);
        Invalidate(FALSE);
    }

    float NextNoise() {
        m_rng = m_rng * 1664525u + 1013904223u;
        return ((float)((int)(m_rng >> 16) & 0xFFFF) / 32768.0f) - 1.0f;
    }

    u32 CurrentTotalSamples() const {
        const TrackEntry& tr = m_tracks[m_playingIdx];
        if (tr.builtinId < 0 && tr.wavDataBytes > 0) {
            int fb = (int)(tr.wavChannels * (tr.wavBits / 8));
            u32 srcFrames = fb > 0 ? (tr.wavDataBytes / (u32)fb) : SAMPLE_RATE;
            return (u32)(((unsigned long long)srcFrames * SAMPLE_RATE) / (tr.wavSampleRate ? tr.wavSampleRate : SAMPLE_RATE));
        }
        return (u32)(tr.durationSec > 0 ? tr.durationSec : 90) * (u32)SAMPLE_RATE;
    }

    void ApplyPreset(int idx) {
        m_presetIdx = ((idx % NUM_PRESETS) + NUM_PRESETS) % NUM_PRESETS;
        m_preamp = kEqPresets[m_presetIdx].preamp;
        for (int i = 0; i < NUM_EQ_BANDS; i++) {
            m_eq[i] = kEqPresets[m_presetIdx].bands[i];
        }
        str_copy(m_statusMsg, kEqPresets[m_presetIdx].name, sizeof(m_statusMsg));
        Invalidate(FALSE);
    }

    // ------------------------------------------------------------------------
    // Real-Time Stereo DSP Synth + WAV Streamer + 3-Band EQ + Spectrum
    // ------------------------------------------------------------------------

    void RenderBuffer(i16* dst, int frames) {
        const TrackEntry& tr = m_tracks[m_playingIdx];
        const float vol = (float)m_volume / 100.0f;
        const float pan = (float)m_balance / 100.0f; // -1..+1
        const float panL = pan > 0.0f ? (1.0f - pan) : 1.0f;
        const float panR = pan < 0.0f ? (1.0f + pan) : 1.0f;
        const float invSr = 1.0f / (float)SAMPLE_RATE;

        // Compute 3-band EQ gains from the 10-band sliders + preamp
        float preGain = m_eqEnabled ? db_to_gain((float)m_preamp * 0.6f) : 1.0f;
        float lowDb  = (float)(m_eq[0] + m_eq[1] + m_eq[2]) / 3.0f;
        float midDb  = (float)(m_eq[3] + m_eq[4] + m_eq[5]) / 3.0f;
        float highDb = (float)(m_eq[6] + m_eq[7] + m_eq[8] + m_eq[9]) / 4.0f;
        float lowGain  = m_eqEnabled ? db_to_gain(lowDb * 0.7f) : 1.0f;
        float midGain  = m_eqEnabled ? db_to_gain(midDb * 0.6f) : 1.0f;
        float highGain = m_eqEnabled ? db_to_gain(highDb * 0.7f) : 1.0f;

        // Musical patterns
        static const int kIntroLead[16] = { 64, 67, 71, 76, 74, 71, 69, 67, 64, 67, 72, 76, 79, 76, 74, 71 };
        static const int kIntroBass[4]  = { 40, 43, 45, 47 };
        static const int kSynthArp[16]  = { 45, 52, 57, 60, 64, 60, 57, 52, 41, 48, 53, 57, 60, 57, 53, 48 };
        static const int kAcidSeq[16]   = { 36, 36, 48, 36, 39, 36, 43, 46, 36, 36, 48, 43, 39, 41, 43, 36 };
        static const int kLofiChords[4][4] = {
            { 48, 55, 59, 62 }, // Cmaj9
            { 45, 52, 55, 59 }, // Am9
            { 41, 48, 52, 57 }, // Fmaj7
            { 43, 50, 53, 59 }  // G13
        };
        static const int kEuroLead[16]  = { 69, 72, 76, 76, 79, 76, 74, 72, 65, 69, 72, 72, 74, 72, 71, 67 };
        static const int kEuroBass[4]   = { 45, 45, 41, 43 };
        static const int kSpaceChords[4][3] = {
            { 48, 55, 62 },
            { 44, 51, 58 },
            { 46, 53, 60 },
            { 43, 50, 57 }
        };

        u32 totalSamples = CurrentTotalSamples();
        float maxL = 0.0f, maxR = 0.0f;

        for (int i = 0; i < frames; i++) {
            float l = 0.0f, r = 0.0f;
            u32 s = m_samplePos++;
            if (totalSamples > 0 && m_samplePos >= totalSamples) {
                if (m_repeat) {
                    m_samplePos = 0;
                } else {
                    m_samplePos = 0;
                }
            }

            if (tr.builtinId < 0 && tr.wavDataBytes > 0) {
                // Stream loaded RIFF/WAVE PCM
                int frameBytes = (int)(tr.wavChannels * (tr.wavBits / 8));
                u32 totalSrcFrames = frameBytes > 0 ? (tr.wavDataBytes / (u32)frameBytes) : 1;
                u32 srcIdx = (u32)(((unsigned long long)s * tr.wavSampleRate) / SAMPLE_RATE) % totalSrcFrames;
                const u8* p = g_wavBuf + tr.wavDataOffset + srcIdx * (u32)frameBytes;
                if (tr.wavBits == 8) {
                    l = ((float)p[0] - 128.0f) / 128.0f;
                    r = (tr.wavChannels >= 2) ? (((float)p[1] - 128.0f) / 128.0f) : l;
                } else {
                    l = (float)(*(const i16*)(p)) / 32768.0f;
                    r = (tr.wavChannels >= 2) ? ((float)(*(const i16*)(p + 2)) / 32768.0f) : l;
                }
            } else if (tr.builtinId == 0) {
                // 01. DJ Llama - Winamp Intro (Chiptune 136 BPM)
                u32 stepLen = SAMPLE_RATE / 9;
                int step = (int)((s / stepLen) % 16);
                float t = (float)(s % stepLen) / (float)stepLen;
                float env = 1.0f - t * 0.65f;
                float fLead = midi_to_hz(kIntroLead[step]);
                float fBass = midi_to_hz(kIntroBass[(step / 4) % 4]);
                m_phA += fLead * invSr;
                m_phB += (fLead * 1.5f) * invSr;
                m_phBass += fBass * invSr;
                float lead = osc_square(m_phA, 0.25f) * 0.34f * env;
                float harm = osc_square(m_phB, 0.5f) * 0.14f * env;
                float bass = osc_tri(m_phBass) * 0.38f;
                float hat = ((step & 1) && t < 0.18f) ? (NextNoise() * 0.18f * (1.0f - t / 0.18f)) : 0.0f;
                float kick = ((step % 4) == 0 && t < 0.25f) ? (fast_sin(t * 24.0f * (1.0f - t * 2.2f)) * 0.45f * (1.0f - t * 4.0f)) : 0.0f;
                l = lead * 0.9f + harm * 0.6f + bass + kick + hat * 0.7f;
                r = lead * 0.7f + harm * 1.0f + bass + kick + hat * 1.0f;
            } else if (tr.builtinId == 1) {
                // 02. Neon Midnight - Synthwave Drive (118 BPM)
                u32 stepLen = SAMPLE_RATE / 8;
                int step = (int)((s / stepLen) % 16);
                float t = (float)(s % stepLen) / (float)stepLen;
                float env = 1.0f - t * 0.7f;
                float fArp = midi_to_hz(kSynthArp[step]);
                float fBass = midi_to_hz(step < 8 ? 33 : 29);
                m_phA += fArp * invSr;
                m_phB += (fArp * 1.005f) * invSr;
                m_phBass += fBass * invSr;
                float arp = (osc_saw(m_phA) + osc_saw(m_phB)) * 0.18f * env;
                float bass = (osc_saw(m_phBass) * 0.30f + fast_sin(m_phBass) * 0.25f) * (1.0f - t * 0.4f);
                float kick = ((step % 4) == 0 && t < 0.28f) ? (fast_sin(t * 28.0f * (1.0f - t * 2.0f)) * 0.55f * (1.0f - t * 3.5f)) : 0.0f;
                float snare = ((step % 8) == 4 && t < 0.35f) ? (NextNoise() * 0.32f * (1.0f - t * 2.8f)) : 0.0f;
                l = arp * 1.0f + bass + kick + snare * 0.85f;
                r = arp * 0.75f + bass + kick + snare * 1.0f;
            } else if (tr.builtinId == 2) {
                // 03. Acid 303 - Warehouse Techno (132 BPM)
                u32 stepLen = SAMPLE_RATE / 9;
                int step = (int)((s / stepLen) % 16);
                float t = (float)(s % stepLen) / (float)stepLen;
                float fAcid = midi_to_hz(kAcidSeq[step]);
                m_phA += fAcid * invSr;
                m_phBass += (fAcid * 0.5f) * invSr;
                float sweep = 0.08f + 0.35f * (0.5f + 0.5f * fast_sin((float)s * invSr * 0.18f)) * (1.0f - t * 0.6f);
                float rawAcid = osc_saw(m_phA) * 0.65f + osc_square(m_phA, 0.35f) * 0.25f;
                m_acidFilt += sweep * (rawAcid - m_acidFilt);
                float acid = clampf(m_acidFilt * 1.6f, -0.7f, 0.7f) * 0.55f;
                float kick = ((step % 4) == 0 && t < 0.32f) ? (fast_sin(t * 32.0f * (1.0f - t * 1.8f)) * 0.65f * (1.0f - t * 3.0f)) : 0.0f;
                float hat = ((step % 2) == 1 && t < 0.14f) ? (NextNoise() * 0.22f * (1.0f - t / 0.14f)) : 0.0f;
                l = acid + kick + hat * 0.9f;
                r = acid * 0.92f + kick + hat * 1.1f;
            } else if (tr.builtinId == 3) {
                // 04. Sunset Rhodes - Lo-Fi Chill (88 BPM)
                int bar = (int)((s / (SAMPLE_RATE * 2)) % 4);
                float f0 = midi_to_hz(kLofiChords[bar][0]);
                float f1 = midi_to_hz(kLofiChords[bar][1]);
                float f2 = midi_to_hz(kLofiChords[bar][2]);
                float f3 = midi_to_hz(kLofiChords[bar][3]);
                float trem = 0.82f + 0.18f * fast_sin((float)s * invSr * 4.2f);
                m_phA += f0 * invSr;
                m_phB += f1 * invSr;
                m_phC += f2 * invSr;
                m_phSub += f3 * invSr;
                float keys = (fast_sin(m_phA) + fast_sin(m_phB) + fast_sin(m_phC) * 0.8f + fast_sin(m_phSub) * 0.7f) * 0.18f * trem;
                float dust = NextNoise() * 0.015f;
                l = keys * 1.0f + dust;
                r = keys * 0.9f + dust;
            } else if (tr.builtinId == 4) {
                // 05. Cyber Arcade - Eurodance 98 (140 BPM)
                u32 stepLen = SAMPLE_RATE / 9;
                int step = (int)((s / stepLen) % 16);
                float t = (float)(s % stepLen) / (float)stepLen;
                float env = 1.0f - t * 0.55f;
                float fLead = midi_to_hz(kEuroLead[step]);
                float fBass = midi_to_hz(kEuroBass[(step / 4) % 4] + ((step & 1) ? 12 : 0));
                m_phA += fLead * invSr;
                m_phB += (fLead * 1.008f) * invSr;
                m_phBass += fBass * invSr;
                float superSaw = (osc_saw(m_phA) + osc_saw(m_phB) + osc_square(m_phA, 0.5f) * 0.5f) * 0.18f * env;
                float bass = osc_saw(m_phBass) * 0.30f * (1.0f - t * 0.5f);
                float kick = ((step % 4) == 0 && t < 0.25f) ? (fast_sin(t * 30.0f * (1.0f - t * 2.0f)) * 0.58f * (1.0f - t * 3.8f)) : 0.0f;
                l = superSaw * 1.05f + bass + kick;
                r = superSaw * 0.88f + bass + kick;
            } else {
                // 06. Ambient 98 - Deep Space Pad
                int bar = (int)((s / (SAMPLE_RATE * 3)) % 4);
                float f0 = midi_to_hz(kSpaceChords[bar][0]);
                float f1 = midi_to_hz(kSpaceChords[bar][1]);
                float f2 = midi_to_hz(kSpaceChords[bar][2]);
                m_phA += f0 * invSr;
                m_phB += (f1 * 1.003f) * invSr;
                m_phC += (f2 * 0.997f) * invSr;
                float padL = (fast_sin(m_phA) + osc_tri(m_phB) * 0.7f + fast_sin(m_phC) * 0.5f) * 0.24f;
                float padR = (fast_sin(m_phA) + fast_sin(m_phB) * 0.6f + osc_tri(m_phC) * 0.7f) * 0.24f;
                l = padL;
                r = padR;
            }

            // 3-band EQ filter (low split ~280 Hz, high split ~3.2 kHz)
            if (m_eqEnabled) {
                m_lpL += 0.042f * (l - m_lpL);
                m_lpR += 0.042f * (r - m_lpR);
                m_hpL += 0.36f  * (l - m_hpL);
                m_hpR += 0.36f  * (r - m_hpR);
                float midL = m_hpL - m_lpL;
                float midR = m_hpR - m_lpR;
                float hiL  = l - m_hpL;
                float hiR  = r - m_hpR;
                l = (m_lpL * lowGain + midL * midGain + hiL * highGain) * preGain;
                r = (m_lpR * lowGain + midR * midGain + hiR * highGain) * preGain;
            }

            l = clampf(l * vol * panL, -0.98f, 0.98f);
            r = clampf(r * vol * panR, -0.98f, 0.98f);

            float al = l < 0.0f ? -l : l;
            float ar = r < 0.0f ? -r : r;
            if (al > maxL) maxL = al;
            if (ar > maxR) maxR = ar;

            dst[i * 2 + 0] = (i16)(l * 32767.0f);
            dst[i * 2 + 1] = (i16)(r * 32767.0f);
        }

        // Update stereo VU
        m_vuL = maxL > m_vuL ? maxL : m_vuL * 0.85f;
        m_vuR = maxR > m_vuR ? maxR : m_vuR * 0.85f;

        // Capture oscilloscope waveform (96 points)
        int stepSc = frames / 96;
        if (stepSc < 1) stepSc = 1;
        for (int i = 0; i < 96; i++) {
            int idx = i * stepSc;
            if (idx >= frames) idx = frames - 1;
            float mono = ((float)dst[idx * 2] + (float)dst[idx * 2 + 1]) / 65536.0f;
            m_scope[i] = mono;
        }

        // Real-time 19-band spectrum (Goertzel / DFT energy over 19 log-spaced freqs)
        static const float kBandFreqs[NUM_SPEC_BANDS] = {
            65.0f, 95.0f, 130.0f, 180.0f, 240.0f, 330.0f, 450.0f, 620.0f,
            850.0f, 1150.0f, 1550.0f, 2100.0f, 2800.0f, 3700.0f, 4900.0f,
            6400.0f, 8200.0f, 10800.0f, 14000.0f
        };
        const int dftN = 128;
        for (int b = 0; b < NUM_SPEC_BANDS; b++) {
            float re = 0.0f, im = 0.0f;
            float stepPh = kBandFreqs[b] * invSr * 2.0f; // subsampled by 2
            for (int n = 0; n < dftN; n++) {
                float x = (float)dst[n * 4] / 32768.0f;
                float ph = stepPh * (float)n;
                re += x * fast_sin(ph + 0.25f);
                im += x * fast_sin(ph);
            }
            float mag = (re * re + im * im) / (float)(dftN * dftN);
            // Approximate sqrt via fast scaling + boost high bands slightly
            float level = clampf(mag * (28.0f + (float)b * 4.5f), 0.0f, 1.0f);
            // Square-root-like perceptual curve
            level = level * (1.7f - 0.7f * level);
            if (level > m_spec[b]) m_spec[b] = level;
            else m_spec[b] = m_spec[b] * 0.72f + level * 0.28f;

            if (m_spec[b] > m_peaks[b]) m_peaks[b] = m_spec[b];
            else {
                m_peaks[b] -= 0.045f;
                if (m_peaks[b] < m_spec[b]) m_peaks[b] = m_spec[b];
            }
        }
    }

    // ------------------------------------------------------------------------
    // Win32 waveOut AudioWorklet Transport
    // ------------------------------------------------------------------------

    void StartPlayback() {
        if (m_playing && m_paused && m_hWaveOut) {
            waveOutRestart(m_hWaveOut);
            m_paused = FALSE;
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

        MMRESULT res = waveOutOpen(&m_hWaveOut, WAVE_MAPPER, &wfx, (DWORD_PTR)m_hWnd, 0, CALLBACK_WINDOW);
        if (res != MMSYSERR_NOERROR || !m_hWaveOut) {
            str_copy(m_statusMsg, "waveOutOpen failed", sizeof(m_statusMsg));
            Invalidate(FALSE);
            return;
        }

        m_playing = TRUE;
        m_paused = FALSE;
        m_statusMsg[0] = '\0';

        for (int b = 0; b < NUM_BUFS; b++) {
            ZeroMemory(&g_waveHdr[b], sizeof(WAVEHDR));
            g_waveHdr[b].lpData         = (LPSTR)g_pcmBuf[b];
            g_waveHdr[b].dwBufferLength = BUF_FRAMES * 4;
            g_waveHdr[b].dwUser         = (DWORD_PTR)b;
            waveOutPrepareHeader(m_hWaveOut, &g_waveHdr[b], sizeof(WAVEHDR));
            RenderBuffer(g_pcmBuf[b], BUF_FRAMES);
            waveOutWrite(m_hWaveOut, &g_waveHdr[b], sizeof(WAVEHDR));
        }
        Invalidate(FALSE);
    }

    void PausePlayback() {
        if (!m_playing || !m_hWaveOut) return;
        if (!m_paused) {
            waveOutPause(m_hWaveOut);
            m_paused = TRUE;
        } else {
            waveOutRestart(m_hWaveOut);
            m_paused = FALSE;
        }
        Invalidate(FALSE);
    }

    void StopPlayback() {
        if (m_hWaveOut) {
            waveOutReset(m_hWaveOut);
            for (int b = 0; b < NUM_BUFS; b++) {
                waveOutUnprepareHeader(m_hWaveOut, &g_waveHdr[b], sizeof(WAVEHDR));
            }
            waveOutClose(m_hWaveOut);
            m_hWaveOut = 0;
        }
        m_playing = FALSE;
        m_paused = FALSE;
        m_samplePos = 0;
        for (int i = 0; i < 96; i++) m_scope[i] = 0.0f;
        for (int i = 0; i < NUM_SPEC_BANDS; i++) { m_spec[i] = 0.0f; m_peaks[i] = 0.0f; }
        m_vuL = m_vuR = 0.0f;
        Invalidate(FALSE);
    }

    void PlayTrackAt(int idx) {
        if (m_trackCount <= 0) return;
        idx = ((idx % m_trackCount) + m_trackCount) % m_trackCount;
        m_playingIdx = idx;
        m_selectedIdx = idx;
        m_samplePos = 0;
        m_phA = m_phB = m_phC = m_phBass = m_phSub = 0.0f;
        m_marqueeOffset = 0;
        if (!m_playing) {
            StartPlayback();
        } else if (m_paused) {
            PausePlayback();
        }
        Invalidate(FALSE);
    }

    void SwitchTrack(int delta) {
        if (m_trackCount <= 0) return;
        int nextIdx;
        if (m_shuffle && m_trackCount > 1) {
            m_rng = m_rng * 1664525u + 1013904223u;
            nextIdx = (int)((m_rng >> 16) % (u32)m_trackCount);
            if (nextIdx == m_playingIdx) nextIdx = (nextIdx + 1) % m_trackCount;
        } else {
            nextIdx = ((m_playingIdx + delta) % m_trackCount + m_trackCount) % m_trackCount;
        }
        PlayTrackAt(nextIdx);
    }

    // ------------------------------------------------------------------------
    // RIFF/WAVE File Loading (Open Dialog & Drag-and-Drop) + Export
    // ------------------------------------------------------------------------

    BOOL LoadWavFromPath(const char* pathBuf) {
        HANDLE hFile = CreateFileA(pathBuf, 0x80000000 /* GENERIC_READ */, 1, NULL, 3 /* OPEN_EXISTING */, 0x80, NULL);
        if (!hFile || hFile == (HANDLE)-1) return FALSE;
        DWORD bytesRead = 0;
        BOOL ok = ReadFile(hFile, g_wavBuf, MAX_WAV_BYTES, &bytesRead, NULL);
        CloseHandle(hFile);
        if (!ok || bytesRead < 44) return FALSE;

        if (g_wavBuf[0] != 'R' || g_wavBuf[1] != 'I' || g_wavBuf[2] != 'F' || g_wavBuf[3] != 'F' ||
            g_wavBuf[8] != 'W' || g_wavBuf[9] != 'A' || g_wavBuf[10] != 'V' || g_wavBuf[11] != 'E') {
            return FALSE;
        }

        u16 ch = 2, bits = 16;
        u32 sr = SAMPLE_RATE, dataOff = 0, dataLen = 0;
        u32 pos = 12;
        while (pos + 8 <= bytesRead) {
            u32 cid = *(const u32*)(g_wavBuf + pos);
            u32 csz = *(const u32*)(g_wavBuf + pos + 4);
            pos += 8;
            if (cid == 0x20746d66u && csz >= 16 && pos + 16 <= bytesRead) { // "fmt "
                ch   = *(const u16*)(g_wavBuf + pos + 2);
                sr   = *(const u32*)(g_wavBuf + pos + 4);
                bits = *(const u16*)(g_wavBuf + pos + 14);
            } else if (cid == 0x61746164u) { // "data"
                dataOff = pos;
                dataLen = (pos + csz <= bytesRead) ? csz : (bytesRead - pos);
                break;
            }
            pos += (csz + 1u) & ~1u;
        }
        if (dataLen == 0) return FALSE;

        const char* base = pathBuf;
        for (const char* q = pathBuf; *q; q++) {
            if (*q == '\\' || *q == '/') base = q + 1;
        }

        // Reuse existing WAV slot or append
        int slot = -1;
        for (int i = BUILTIN_COUNT; i < m_trackCount; i++) {
            if (m_tracks[i].builtinId < 0) { slot = i; break; }
        }
        if (slot < 0) {
            if (m_trackCount < MAX_PLAYLIST) slot = m_trackCount++;
            else slot = MAX_PLAYLIST - 1;
        }

        TrackEntry& tr = m_tracks[slot];
        str_copy(tr.title, base, sizeof(tr.title));
        tr.builtinId = -1;
        tr.wavDataOffset = dataOff;
        tr.wavDataBytes = dataLen;
        tr.wavSampleRate = sr ? sr : SAMPLE_RATE;
        tr.wavChannels = ch ? ch : 2;
        tr.wavBits = (bits == 8 || bits == 16) ? bits : 16;
        int fb = (int)(tr.wavChannels * (tr.wavBits / 8));
        u32 totalFrames = fb > 0 ? (dataLen / (u32)fb) : tr.wavSampleRate;
        tr.durationSec = (int)(totalFrames / tr.wavSampleRate);
        if (tr.durationSec < 1) tr.durationSec = 1;
        tr.kbps = (int)((tr.wavSampleRate * tr.wavChannels * tr.wavBits) / 1000);

        PlayTrackAt(slot);
        return TRUE;
    }

    void OnOpenWav() {
        OPENFILENAMEA ofn;
        char pathBuf[260];
        ZeroMemory(&ofn, sizeof(ofn));
        ZeroMemory(pathBuf, sizeof(pathBuf));
        ofn.lStructSize = sizeof(ofn);
        ofn.hwndOwner   = m_hWnd;
        ofn.lpstrFilter = "WAV Audio (*.wav)\0*.wav\0All Files (*.*)\0*.*\0";
        ofn.lpstrFile   = pathBuf;
        ofn.nMaxFile    = sizeof(pathBuf);
        ofn.lpstrTitle  = "WinAmp 98 - Open Audio File";
        ofn.Flags       = 0x00001000;
        if (!GetOpenFileNameA(&ofn)) return;
        if (!LoadWavFromPath(pathBuf)) {
            ::MessageBoxA(m_hWnd, "Could not parse RIFF/WAVE PCM file.", "WinAmp 98", MB_OK | MB_ICONERROR);
        }
    }

    void OnExportWav() {
        OPENFILENAMEA ofn;
        char pathBuf[260];
        ZeroMemory(&ofn, sizeof(ofn));
        str_copy(pathBuf, "winamp_track.wav", sizeof(pathBuf));
        ofn.lStructSize = sizeof(ofn);
        ofn.hwndOwner   = m_hWnd;
        ofn.lpstrFilter = "WAV Audio (*.wav)\0*.wav\0";
        ofn.lpstrFile   = pathBuf;
        ofn.nMaxFile    = sizeof(pathBuf);
        ofn.lpstrDefExt = "wav";
        ofn.lpstrTitle  = "WinAmp 98 - Export 2s PCM Track";
        if (!GetSaveFileNameA(&ofn)) return;

        const u32 exportFrames = SAMPLE_RATE * 2;
        const u32 dataBytes = exportFrames * 4;
        const u32 fileBytes = 44 + dataBytes;
        u8* p = g_wavBuf;
        p[0]='R'; p[1]='I'; p[2]='F'; p[3]='F';
        *(u32*)(p + 4) = fileBytes - 8;
        p[8]='W'; p[9]='A'; p[10]='V'; p[11]='E';
        p[12]='f'; p[13]='m'; p[14]='t'; p[15]=' ';
        *(u32*)(p + 16) = 16;
        *(u16*)(p + 20) = 1;
        *(u16*)(p + 22) = 2;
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
            WriteFile(hFile, g_wavBuf, fileBytes, &written, NULL);
            CloseHandle(hFile);
            str_copy(m_statusMsg, "Exported WAV", sizeof(m_statusMsg));
            Invalidate(FALSE);
        }
    }

    // ------------------------------------------------------------------------
    // Classic Winamp 2.x Painting
    // ------------------------------------------------------------------------

    void DrawWinampHeaderBar(CDC& dc, int y, const char* label) {
        FillSolid(dc, 0, y, WIN_CLIENT_W, 14, RGB(28, 32, 46));
        // Classic horizontal pinstripes flanking title
        for (int lineY = y + 3; lineY <= y + 10; lineY += 2) {
            FillSolid(dc, 6, lineY, 108, 1, RGB(66, 74, 102));
            FillSolid(dc, 238, lineY, 108, 1, RGB(66, 74, 102));
        }
        FillSolid(dc, 6, y + 5, 108, 2, RGB(204, 178, 92));
        FillSolid(dc, 238, y + 5, 108, 2, RGB(204, 178, 92));

        dc.SelectObject(m_fontSmall);
        dc.SetBkMode(TRANSPARENT);
        dc.SetTextColor(RGB(230, 224, 196));
        int len = str_len(label);
        dc.TextOut(WIN_CLIENT_W / 2 - (len * 3), y + 1, label, len);
    }

    void DrawTransportButton(CDC& dc, int x, int y, int w, int h, int kind, bool pressed) {
        COLORREF face = pressed ? RGB(42, 48, 66) : RGB(62, 68, 90);
        FillSolid(dc, x, y, w, h, face);
        if (pressed) DrawBevel(dc, x, y, w, h, RGB(14, 16, 22), RGB(120, 130, 158));
        else DrawBevel(dc, x, y, w, h, RGB(126, 136, 164), RGB(14, 16, 22));

        int cx = x + w / 2;
        int cy = y + h / 2;
        COLORREF ink = RGB(220, 230, 245);
        if (kind == 1) { // Prev |<
            FillSolid(dc, cx - 5, cy - 4, 2, 9, ink);
            for (int k = 0; k < 5; k++) FillSolid(dc, cx - 2 + k, cy - k, 1, 2 * k + 1, ink);
        } else if (kind == 2) { // Play >
            COLORREF pInk = (m_playing && !m_paused) ? RGB(0, 255, 72) : ink;
            for (int k = 0; k < 6; k++) FillSolid(dc, cx - 3 + k, cy - 5 + k, 1, 11 - 2 * k, pInk);
        } else if (kind == 3) { // Pause ||
            COLORREF pInk = m_paused ? RGB(255, 220, 40) : ink;
            FillSolid(dc, cx - 4, cy - 4, 3, 9, pInk);
            FillSolid(dc, cx + 1, cy - 4, 3, 9, pInk);
        } else if (kind == 4) { // Stop []
            FillSolid(dc, cx - 4, cy - 4, 8, 8, ink);
        } else if (kind == 5) { // Next >|
            for (int k = 0; k < 5; k++) FillSolid(dc, cx - 4 + k, cy - 4 + k, 1, 9 - 2 * k, ink);
            FillSolid(dc, cx + 3, cy - 4, 2, 9, ink);
        } else if (kind == 6) { // Eject ^_
            for (int k = 0; k < 5; k++) FillSolid(dc, cx - k, cy - 4 + k, 2 * k + 1, 1, ink);
            FillSolid(dc, cx - 4, cy + 3, 9, 2, ink);
        }
    }

    void DrawLedToggle(CDC& dc, int x, int y, int w, int h, const char* text, BOOL active) {
        DrawRaisedBox(dc, x, y, w, h, active ? RGB(54, 62, 84) : RGB(44, 50, 68));
        FillSolid(dc, x + 4, y + 4, 4, 4, active ? RGB(0, 255, 72) : RGB(24, 44, 30));
        dc.SelectObject(m_fontSmall);
        dc.SetBkMode(TRANSPARENT);
        dc.SetTextColor(active ? RGB(170, 255, 190) : RGB(170, 178, 200));
        dc.TextOut(x + 11, y + 2, text, str_len(text));
    }

    void PaintMainDeck(CDC& dc) {
        // Dark metallic chassis
        FillSolid(dc, 0, 0, WIN_CLIENT_W, DECK_H, RGB(34, 38, 52));
        DrawBevel(dc, 0, 0, WIN_CLIENT_W, DECK_H, RGB(88, 96, 122), RGB(12, 14, 20));
        DrawWinampHeaderBar(dc, 0, "WINAMP");

        // --- Left LCD: Status + 7-Seg Time + Visualizer ---
        DrawSunkenBox(dc, 8, 18, 126, 68, RGB(0, 4, 2));

        // Status glyph
        if (m_playing && !m_paused) {
            for (int k = 0; k < 4; k++) FillSolid(dc, 14 + k, 25 + k, 1, 7 - 2 * k, RGB(0, 255, 68));
        } else if (m_paused) {
            FillSolid(dc, 14, 25, 2, 7, RGB(255, 210, 40));
            FillSolid(dc, 18, 25, 2, 7, RGB(255, 210, 40));
        } else {
            FillSolid(dc, 14, 25, 6, 6, RGB(220, 40, 40));
        }

        // 7-Segment MM:SS LED clock
        u32 secs = m_samplePos / SAMPLE_RATE;
        int mins = (int)((secs / 60) % 100);
        int remS = (int)(secs % 60);
        DrawLedDigit(dc, 34, 22, mins / 10);
        DrawLedDigit(dc, 49, 22, mins % 10);
        // Blinking colon
        COLORREF colCol = (!m_playing || (secs & 1) == 0) ? RGB(0, 255, 68) : RGB(12, 48, 20);
        FillSolid(dc, 64, 26, 2, 2, colCol);
        FillSolid(dc, 64, 33, 2, 2, colCol);
        DrawLedDigit(dc, 70, 22, remS / 10);
        DrawLedDigit(dc, 85, 22, remS % 10);

        // Visualizer viewport (x=12, y=46, w=118, h=36)
        int vx = 12, vy = 46, vw = 118, vh = 36;
        FillSolid(dc, vx, vy, vw, vh, RGB(0, 8, 4));
        if (m_visMode == 0) {
            // 19-band Winamp Spectrum Analyzer with falling white peak caps
            int colW = vw / NUM_SPEC_BANDS; // 6 px
            for (int b = 0; b < NUM_SPEC_BANDS; b++) {
                int bh = (int)(m_spec[b] * (float)(vh - 3));
                int bx = vx + b * colW + 1;
                int bw = colW - 2;
                // Segmented green -> yellow -> red rows (every 2px)
                for (int row = 0; row < bh; row += 2) {
                    int py = vy + vh - 2 - row;
                    float frac = (float)row / (float)(vh - 3);
                    COLORREF col = frac > 0.72f ? RGB(255, 42, 24)
                                 : frac > 0.42f ? RGB(248, 224, 16)
                                 : RGB(0, 228, 56);
                    FillSolid(dc, bx, py, bw, 1, col);
                }
                int pkH = (int)(m_peaks[b] * (float)(vh - 3));
                if (pkH > 1) {
                    FillSolid(dc, bx, vy + vh - 2 - pkH, bw, 1, RGB(230, 245, 255));
                }
            }
        } else if (m_visMode == 1) {
            // Oscilloscope
            FillSolid(dc, vx, vy + vh / 2, vw, 1, RGB(8, 36, 18));
            CPen scopePen(PS_SOLID, 1, RGB(0, 255, 88));
            dc.SelectObject(&scopePen);
            for (int i = 0; i < 96; i++) {
                int px = vx + (i * (vw - 1)) / 95;
                int py = vy + vh / 2 - (int)(m_scope[i] * (float)(vh / 2 - 2));
                if (i == 0) dc.MoveTo(px, py);
                else dc.LineTo(px, py);
            }
        } else {
            // Stereo VU Peak Meters
            int barW = vw - 18;
            int wL = (int)(m_vuL * (float)barW);
            int wR = (int)(m_vuR * (float)barW);
            dc.SelectObject(m_fontSmall);
            dc.SetBkMode(TRANSPARENT);
            dc.SetTextColor(RGB(0, 220, 80));
            dc.TextOut(vx + 2, vy + 5, "L", 1);
            dc.TextOut(vx + 2, vy + 20, "R", 1);
            for (int x = 0; x < wL; x += 3) {
                float f = (float)x / (float)barW;
                COLORREF c = f > 0.75f ? RGB(255, 40, 24) : f > 0.45f ? RGB(248, 224, 16) : RGB(0, 232, 60);
                FillSolid(dc, vx + 14 + x, vy + 6, 2, 8, c);
            }
            for (int x = 0; x < wR; x += 3) {
                float f = (float)x / (float)barW;
                COLORREF c = f > 0.75f ? RGB(255, 40, 24) : f > 0.45f ? RGB(248, 224, 16) : RGB(0, 232, 60);
                FillSolid(dc, vx + 14 + x, vy + 21, 2, 8, c);
            }
        }

        // --- Right LCD: Scrolling Marquee + kbps/kHz/STEREO + Volume/Balance ---
        DrawSunkenBox(dc, 140, 18, 204, 22, RGB(0, 4, 2));
        // Build marquee string
        const TrackEntry& tr = m_tracks[m_playingIdx];
        char marq[160];
        char* mp = marq;
        if (m_statusMsg[0]) {
            mp = append_str(mp, "[");
            mp = append_str(mp, m_statusMsg);
            mp = append_str(mp, "] ");
        }
        mp = append_int(mp, m_playingIdx + 1);
        mp = append_str(mp, ". ");
        mp = append_str(mp, tr.title);
        mp = append_str(mp, " (");
        mp = append_2d(mp, tr.durationSec / 60);
        mp = append_str(mp, ":");
        mp = append_2d(mp, tr.durationSec % 60);
        mp = append_str(mp, ")   ***   ");
        int mlen = str_len(marq);
        char viewStr[36];
        int visChars = 27;
        for (int i = 0; i < visChars; i++) {
            viewStr[i] = marq[(m_marqueeOffset + i) % (mlen > 0 ? mlen : 1)];
        }
        viewStr[visChars] = '\0';
        dc.SelectObject(m_fontMono);
        dc.SetBkMode(TRANSPARENT);
        dc.SetTextColor(RGB(0, 255, 72));
        dc.TextOut(145, 22, viewStr, visChars);

        // kbps + kHz + MONO / STEREO badges
        DrawSunkenBox(dc, 140, 44, 34, 16, RGB(0, 8, 4));
        DrawSunkenBox(dc, 194, 44, 22, 16, RGB(0, 8, 4));
        char kbBuf[12];
        append_int(kbBuf, tr.kbps);
        dc.SelectObject(m_fontSmall);
        dc.SetTextColor(RGB(0, 255, 72));
        dc.TextOut(144, 46, kbBuf, str_len(kbBuf));
        dc.SetTextColor(RGB(160, 170, 194));
        dc.TextOut(176, 46, "kbps", 4);
        dc.SetTextColor(RGB(0, 255, 72));
        dc.TextOut(198, 46, "44", 2);
        dc.SetTextColor(RGB(160, 170, 194));
        dc.TextOut(218, 46, "kHz", 3);

        dc.SetTextColor(RGB(44, 62, 52));
        dc.TextOut(246, 46, "mono", 4);
        dc.SetTextColor(RGB(0, 255, 72));
        dc.TextOut(278, 46, "STEREO", 6);

        // EQ / PL toggle buttons (x=284..344, y=64..84)
        DrawLedToggle(dc, 286, 66, 28, 18, "EQ", m_showEq);
        DrawLedToggle(dc, 316, 66, 28, 18, "PL", m_showPl);

        // Volume slider (x=140, y=68, w=82, h=14)
        DrawSunkenBox(dc, 140, 69, 82, 12, RGB(14, 16, 24));
        int volFill = (m_volume * 78) / 100;
        for (int x = 0; x < volFill; x += 2) {
            float f = (float)x / 78.0f;
            COLORREF c = f > 0.72f ? RGB(230, 48, 28) : f > 0.42f ? RGB(236, 212, 24) : RGB(0, 200, 52);
            FillSolid(dc, 142 + x, 71, 2, 8, c);
        }
        int volKnobX = 141 + (m_volume * 70) / 100;
        DrawRaisedBox(dc, volKnobX, 67, 10, 16, RGB(104, 114, 140));

        // Balance slider (x=228, y=69, w=52, h=12)
        DrawSunkenBox(dc, 228, 69, 52, 12, RGB(14, 16, 24));
        FillSolid(dc, 254, 71, 1, 8, RGB(0, 180, 52));
        int balKnobX = 229 + ((m_balance + 100) * 40) / 200;
        DrawRaisedBox(dc, balKnobX, 67, 10, 16, RGB(104, 114, 140));

        // --- Seek / Position Bar (x=8, y=92, w=336, h=14) ---
        DrawSunkenBox(dc, 8, 93, 336, 12, RGB(12, 14, 22));
        u32 totS = CurrentTotalSamples();
        int seekPct = totS > 0 ? (int)(((unsigned long long)m_samplePos * 1000ULL) / totS) : 0;
        if (seekPct > 1000) seekPct = 1000;
        int seekKnobX = 10 + (seekPct * 308) / 1000;
        FillSolid(dc, 10, 96, seekKnobX - 10, 6, RGB(34, 86, 52));
        DrawRaisedBox(dc, seekKnobX, 91, 24, 16, RGB(214, 188, 72));
        FillSolid(dc, seekKnobX + 11, 93, 2, 12, RGB(96, 78, 22));

        // --- Transport Buttons (y=114..136) ---
        DrawTransportButton(dc,   8, 114, 28, 22, 1, m_pressedBtn == 1);
        DrawTransportButton(dc,  38, 114, 28, 22, 2, m_pressedBtn == 2);
        DrawTransportButton(dc,  68, 114, 28, 22, 3, m_pressedBtn == 3);
        DrawTransportButton(dc,  98, 114, 28, 22, 4, m_pressedBtn == 4);
        DrawTransportButton(dc, 128, 114, 28, 22, 5, m_pressedBtn == 5);
        DrawTransportButton(dc, 162, 114, 28, 22, 6, m_pressedBtn == 6);

        // Shuffle & Repeat LED toggles
        DrawLedToggle(dc, 202, 115, 68, 20, "SHUFFLE", m_shuffle);
        DrawLedToggle(dc, 274, 115, 70, 20, "REPEAT",  m_repeat);
    }

    void PaintEqPanel(CDC& dc, int baseY) {
        FillSolid(dc, 0, baseY, WIN_CLIENT_W, EQ_H, RGB(30, 34, 48));
        DrawBevel(dc, 0, baseY, WIN_CLIENT_W, EQ_H, RGB(88, 96, 122), RGB(12, 14, 20));
        DrawWinampHeaderBar(dc, baseY, "WINAMP EQUALIZER");

        // Top controls: ON, PRESETS, and mini EQ curve graph
        DrawLedToggle(dc, 8, baseY + 18, 34, 18, "ON", m_eqEnabled);
        DrawRaisedBox(dc, 46, baseY + 18, 62, 18, RGB(52, 58, 78));
        dc.SelectObject(m_fontSmall);
        dc.SetBkMode(TRANSPARENT);
        dc.SetTextColor(RGB(210, 220, 240));
        dc.TextOut(54, baseY + 21, "PRESETS", 7);

        // Mini EQ response curve (x=116, y=baseY+18, w=228, h=18)
        int gx = 116, gy = baseY + 18, gw = 228, gh = 18;
        DrawSunkenBox(dc, gx, gy, gw, gh, RGB(0, 6, 4));
        FillSolid(dc, gx + 2, gy + gh / 2, gw - 4, 1, RGB(24, 52, 34));
        CPen eqPen(PS_SOLID, 2, m_eqEnabled ? RGB(0, 255, 88) : RGB(80, 100, 88));
        dc.SelectObject(&eqPen);
        for (int b = 0; b < NUM_EQ_BANDS; b++) {
            int px = gx + 8 + (b * (gw - 16)) / (NUM_EQ_BANDS - 1);
            int py = gy + gh / 2 - (m_eq[b] * (gh / 2 - 2)) / 12;
            if (b == 0) dc.MoveTo(px, py);
            else dc.LineTo(px, py);
        }

        // Preamp + 10 vertical sliders (y=baseY+42..baseY+104, h=62)
        int sy = baseY + 42, sh = 62;
        auto drawVertSlider = [&](int sx, int val, const char* lbl) {
            DrawSunkenBox(dc, sx, sy, 14, sh, RGB(12, 14, 22));
            // Colored meter fill from center
            int midY = sy + sh / 2;
            int knobY = sy + ((12 - val) * (sh - 10)) / 24;
            COLORREF fillC = val > 4 ? RGB(230, 72, 36) : val > 0 ? RGB(236, 212, 32) : RGB(0, 186, 68);
            if (val >= 0) FillSolid(dc, sx + 4, knobY + 5, 6, midY - (knobY + 5), fillC);
            else FillSolid(dc, sx + 4, midY, 6, (knobY + 5) - midY, fillC);
            DrawRaisedBox(dc, sx + 1, knobY, 12, 10, RGB(120, 130, 158));
            dc.SelectObject(m_fontSmall);
            dc.SetTextColor(RGB(165, 175, 200));
            dc.TextOut(sx - 1, sy + sh + 3, lbl, str_len(lbl));
        };

        drawVertSlider(14, m_preamp, "PRE");
        // Scale ticks (+12 / 0 / -12)
        dc.SelectObject(m_fontSmall);
        dc.SetTextColor(RGB(130, 140, 165));
        dc.TextOut(34, sy, "+12", 3);
        dc.TextOut(38, sy + sh / 2 - 5, "0", 1);
        dc.TextOut(34, sy + sh - 10, "-12", 3);

        for (int b = 0; b < NUM_EQ_BANDS; b++) {
            drawVertSlider(62 + b * 28, m_eq[b], kEqLabels[b]);
        }
    }

    void PaintPlaylistPanel(CDC& dc, int baseY) {
        FillSolid(dc, 0, baseY, WIN_CLIENT_W, PL_H, RGB(28, 32, 46));
        DrawBevel(dc, 0, baseY, WIN_CLIENT_W, PL_H, RGB(88, 96, 122), RGB(12, 14, 20));
        DrawWinampHeaderBar(dc, baseY, "WINAMP PLAYLIST");

        // Black playlist box (x=8, y=baseY+18, w=336, h=96)
        int bx = 8, by = baseY + 18, bw = 336, bh = 96;
        DrawSunkenBox(dc, bx, by, bw, bh, RGB(0, 0, 0));

        const int rowH = 15;
        int maxVis = (bh - 4) / rowH; // 6 rows
        int startIdx = 0;
        if (m_selectedIdx >= maxVis) startIdx = m_selectedIdx - maxVis + 1;

        dc.SelectObject(m_fontMono);
        dc.SetBkMode(TRANSPARENT);

        int totalDur = 0;
        for (int i = 0; i < m_trackCount; i++) totalDur += m_tracks[i].durationSec;

        for (int r = 0; r < maxVis && (startIdx + r) < m_trackCount; r++) {
            int idx = startIdx + r;
            int ry = by + 2 + r * rowH;
            if (idx == m_selectedIdx) {
                FillSolid(dc, bx + 2, ry, bw - 4, rowH, RGB(0, 0, 198));
            }
            COLORREF txtCol = (idx == m_playingIdx)
                ? RGB(255, 255, 255)
                : (idx == m_selectedIdx ? RGB(170, 255, 190) : RGB(0, 226, 56));
            dc.SetTextColor(txtCol);

            char lineBuf[84];
            char* lp = append_int(lineBuf, idx + 1);
            lp = append_str(lp, ". ");
            lp = append_str(lp, m_tracks[idx].title);
            int lLen = str_len(lineBuf);
            if (lLen > 38) lLen = 38;
            dc.TextOut(bx + 6, ry + 1, lineBuf, lLen);

            char durBuf[12];
            char* dp = append_2d(durBuf, m_tracks[idx].durationSec / 60);
            *dp++ = ':';
            append_2d(dp, m_tracks[idx].durationSec % 60);
            dc.TextOut(bx + bw - 38, ry + 1, durBuf, str_len(durBuf));
        }

        // Playlist footer buttons (y=baseY+118..baseY+136)
        int fy = baseY + 118;
        auto drawPlBtn = [&](int x, int w, const char* lbl) {
            DrawRaisedBox(dc, x, fy, w, 17, RGB(50, 56, 76));
            dc.SelectObject(m_fontSmall);
            dc.SetTextColor(RGB(210, 220, 240));
            dc.TextOut(x + 5, fy + 2, lbl, str_len(lbl));
        };
        drawPlBtn(8,   48, "+ ADD");
        drawPlBtn(60,  48, "- REM");
        drawPlBtn(112, 54, "EXPORT");

        // Total time LCD
        DrawSunkenBox(dc, 250, fy, 94, 17, RGB(0, 6, 4));
        char totBuf[24];
        char* tp = append_int(totBuf, m_trackCount);
        tp = append_str(tp, " trk / ");
        tp = append_2d(tp, totalDur / 60);
        *tp++ = ':';
        append_2d(tp, totalDur % 60);
        dc.SelectObject(m_fontSmall);
        dc.SetTextColor(RGB(0, 255, 72));
        dc.TextOut(256, fy + 2, totBuf, str_len(totBuf));
    }

    // ------------------------------------------------------------------------
    // Mouse & Drag Interaction
    // ------------------------------------------------------------------------

    void UpdateDrag(int x, int y) {
        if (m_dragTarget == DRAG_VOL) {
            m_volume = clampi(((x - 141) * 100) / 78, 0, 100);
            Invalidate(FALSE);
        } else if (m_dragTarget == DRAG_BAL) {
            int bal = clampi((((x - 229) * 200) / 48) - 100, -100, 100);
            if (bal > -10 && bal < 10) bal = 0; // snap to center
            m_balance = bal;
            Invalidate(FALSE);
        } else if (m_dragTarget == DRAG_SEEK) {
            int pct = clampi(((x - 10) * 1000) / 330, 0, 1000);
            u32 tot = CurrentTotalSamples();
            m_samplePos = (u32)(((unsigned long long)tot * (u32)pct) / 1000ULL);
            Invalidate(FALSE);
        } else if (m_dragTarget == DRAG_PREAMP) {
            int sy = DECK_H + 42;
            m_preamp = clampi(12 - ((y - sy) * 24) / 62, -12, 12);
            Invalidate(FALSE);
        } else if (m_dragTarget >= DRAG_EQ_0 && m_dragTarget < DRAG_EQ_0 + NUM_EQ_BANDS) {
            int b = m_dragTarget - DRAG_EQ_0;
            int sy = DECK_H + 42;
            m_eq[b] = clampi(12 - ((y - sy) * 24) / 62, -12, 12);
            Invalidate(FALSE);
        }
    }

    void HandleMouseDown(int x, int y) {
        // Visualizer click -> cycle mode
        if (PtInBox(x, y, 12, 46, 118, 36)) {
            m_visMode = (m_visMode + 1) % 3;
            Invalidate(FALSE);
            return;
        }
        // Volume / Balance / Seek sliders
        if (PtInBox(x, y, 138, 65, 86, 20)) {
            m_dragTarget = DRAG_VOL;
            UpdateDrag(x, y);
            return;
        }
        if (PtInBox(x, y, 226, 65, 56, 20)) {
            m_dragTarget = DRAG_BAL;
            UpdateDrag(x, y);
            return;
        }
        if (PtInBox(x, y, 8, 89, 336, 20)) {
            m_dragTarget = DRAG_SEEK;
            UpdateDrag(x, y);
            return;
        }
        // EQ / PL toggles
        if (PtInBox(x, y, 286, 66, 28, 18)) {
            m_showEq = !m_showEq;
            ResizeToPanels();
            return;
        }
        if (PtInBox(x, y, 316, 66, 28, 18)) {
            m_showPl = !m_showPl;
            ResizeToPanels();
            return;
        }
        // Transport buttons
        if (PtInBox(x, y,   8, 114, 28, 22)) { m_pressedBtn = 1; SwitchTrack(-1); return; }
        if (PtInBox(x, y,  38, 114, 28, 22)) { m_pressedBtn = 2; StartPlayback(); return; }
        if (PtInBox(x, y,  68, 114, 28, 22)) { m_pressedBtn = 3; PausePlayback(); return; }
        if (PtInBox(x, y,  98, 114, 28, 22)) { m_pressedBtn = 4; StopPlayback();  return; }
        if (PtInBox(x, y, 128, 114, 28, 22)) { m_pressedBtn = 5; SwitchTrack(1);  return; }
        if (PtInBox(x, y, 162, 114, 28, 22)) { m_pressedBtn = 6; OnOpenWav();     return; }
        if (PtInBox(x, y, 202, 115, 68, 20)) { m_shuffle = !m_shuffle; Invalidate(FALSE); return; }
        if (PtInBox(x, y, 274, 115, 70, 20)) { m_repeat  = !m_repeat;  Invalidate(FALSE); return; }

        // EQ Panel hits
        if (m_showEq) {
            int ey = DECK_H;
            if (PtInBox(x, y, 8, ey + 18, 34, 18)) {
                m_eqEnabled = !m_eqEnabled;
                Invalidate(FALSE);
                return;
            }
            if (PtInBox(x, y, 46, ey + 18, 62, 18)) {
                ApplyPreset(m_presetIdx + 1);
                return;
            }
            if (PtInBox(x, y, 10, ey + 40, 22, 66)) {
                m_dragTarget = DRAG_PREAMP;
                UpdateDrag(x, y);
                return;
            }
            for (int b = 0; b < NUM_EQ_BANDS; b++) {
                if (PtInBox(x, y, 58 + b * 28, ey + 40, 22, 66)) {
                    m_dragTarget = DRAG_EQ_0 + b;
                    UpdateDrag(x, y);
                    return;
                }
            }
        }

        // Playlist Panel hits
        if (m_showPl) {
            int py = DECK_H + (m_showEq ? EQ_H : 0);
            if (PtInBox(x, y, 8, py + 18, 336, 96)) {
                int rowH = 15;
                int maxVis = (96 - 4) / rowH;
                int startIdx = (m_selectedIdx >= maxVis) ? (m_selectedIdx - maxVis + 1) : 0;
                int row = (y - (py + 20)) / rowH;
                int idx = startIdx + row;
                if (idx >= 0 && idx < m_trackCount) {
                    u32 now = GetTickCount();
                    if (idx == m_lastClickRow && (now - m_lastClickTick) < 450) {
                        PlayTrackAt(idx);
                        m_lastClickRow = -1;
                    } else {
                        m_selectedIdx = idx;
                        m_lastClickRow = idx;
                        m_lastClickTick = now;
                        Invalidate(FALSE);
                    }
                }
                return;
            }
            if (PtInBox(x, y, 8, py + 118, 48, 17)) { OnOpenWav(); return; }
            if (PtInBox(x, y, 60, py + 118, 48, 17)) {
                if (m_selectedIdx >= BUILTIN_COUNT && m_selectedIdx < m_trackCount) {
                    for (int i = m_selectedIdx; i < m_trackCount - 1; i++) m_tracks[i] = m_tracks[i + 1];
                    m_trackCount--;
                    if (m_playingIdx >= m_trackCount) m_playingIdx = 0;
                    if (m_selectedIdx >= m_trackCount) m_selectedIdx = m_trackCount - 1;
                    Invalidate(FALSE);
                }
                return;
            }
            if (PtInBox(x, y, 112, py + 118, 54, 17)) { OnExportWav(); return; }
        }
    }

    // ------------------------------------------------------------------------
    // MFC Menus, Lifecycle & WindowProc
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
        AppendMenuA(hPlay, MF_STRING, IDM_PLAY_PLAY,    "&Play\tX");
        AppendMenuA(hPlay, MF_STRING, IDM_PLAY_PAUSE,   "P&ause\tC");
        AppendMenuA(hPlay, MF_STRING, IDM_PLAY_STOP,    "&Stop\tV");
        AppendMenuA(hPlay, MF_SEPARATOR, 0, "");
        AppendMenuA(hPlay, MF_STRING, IDM_PLAY_PREV,    "P&revious\tZ");
        AppendMenuA(hPlay, MF_STRING, IDM_PLAY_NEXT,    "&Next\tB");
        AppendMenuA(hPlay, MF_SEPARATOR, 0, "");
        AppendMenuA(hPlay, MF_STRING, IDM_PLAY_SHUFFLE, "S&huffle\tS");
        AppendMenuA(hPlay, MF_STRING, IDM_PLAY_REPEAT,  "&Repeat\tR");
        AppendMenuA(hMenu, MF_POPUP, (UINT_PTR)hPlay, "&Play");

        HMENU hView = CreatePopupMenu();
        AppendMenuA(hView, MF_STRING, IDM_VIEW_EQ,  "Toggle &Equalizer");
        AppendMenuA(hView, MF_STRING, IDM_VIEW_PL,  "Toggle &Playlist");
        AppendMenuA(hView, MF_STRING, IDM_VIEW_VIS, "Cycle &Visualizer");
        AppendMenuA(hMenu, MF_POPUP, (UINT_PTR)hView, "&View");

        HMENU hPresets = CreatePopupMenu();
        for (int i = 0; i < NUM_PRESETS; i++) {
            AppendMenuA(hPresets, MF_STRING, (UINT_PTR)(IDM_PRESET_BASE + i), kEqPresets[i].name);
        }
        AppendMenuA(hMenu, MF_POPUP, (UINT_PTR)hPresets, "&EQ Presets");

        HMENU hHelp = CreatePopupMenu();
        AppendMenuA(hHelp, MF_STRING, IDM_HELP_ABOUT, "&About WinAmp 98...");
        AppendMenuA(hMenu, MF_POPUP, (UINT_PTR)hHelp, "&Help");

        ::SetMenu(m_hWnd, hMenu);
    }

    virtual int OnCreate(LPCREATESTRUCT) override {
        BuildMenu();
        m_fontSmall = CreateFontA(-10, 0, 0, 0, 400, 0, 0, 0, 0, 0, 0, 0, 0, "MS Sans Serif");
        m_fontMono  = CreateFontA(-11, 0, 0, 0, 700, 0, 0, 0, 0, 0, 0, 0, 0, "Courier New");
        ::SetTimer(m_hWnd, TIMER_UI_ID, 120, NULL);
        return 0;
    }

    virtual void OnPaint() override {
        CPaintDC dc(this);
        PaintMainDeck(dc);
        int curY = DECK_H;
        if (m_showEq) {
            PaintEqPanel(dc, curY);
            curY += EQ_H;
        }
        if (m_showPl) {
            PaintPlaylistPanel(dc, curY);
        }
    }

    virtual BOOL OnCommand(WPARAM wParam, LPARAM) override {
        int id = LOWORD(wParam);
        if (id >= IDM_PRESET_BASE && id < IDM_PRESET_BASE + NUM_PRESETS) {
            ApplyPreset(id - IDM_PRESET_BASE);
            return TRUE;
        }
        switch (id) {
        case IDM_FILE_OPEN:    OnOpenWav(); return TRUE;
        case IDM_FILE_EXPORT:  OnExportWav(); return TRUE;
        case IDM_FILE_EXIT:    ::DestroyWindow(m_hWnd); return TRUE;
        case IDM_PLAY_PLAY:    StartPlayback(); return TRUE;
        case IDM_PLAY_PAUSE:   PausePlayback(); return TRUE;
        case IDM_PLAY_STOP:    StopPlayback(); return TRUE;
        case IDM_PLAY_PREV:    SwitchTrack(-1); return TRUE;
        case IDM_PLAY_NEXT:    SwitchTrack(1); return TRUE;
        case IDM_PLAY_SHUFFLE: m_shuffle = !m_shuffle; Invalidate(FALSE); return TRUE;
        case IDM_PLAY_REPEAT:  m_repeat  = !m_repeat;  Invalidate(FALSE); return TRUE;
        case IDM_VIEW_EQ:      m_showEq  = !m_showEq;  ResizeToPanels(); return TRUE;
        case IDM_VIEW_PL:      m_showPl  = !m_showPl;  ResizeToPanels(); return TRUE;
        case IDM_VIEW_VIS:     m_visMode = (m_visMode + 1) % 3; Invalidate(FALSE); return TRUE;
        case IDM_HELP_ABOUT:
            ::MessageBoxA(
                m_hWnd,
                "WinAmp 98 (WASM Edition)\n"
                "It really whips the WebAssembly's llama!\n\n"
                "C++ Win32/MFC -> wasm32-wasi + AudioWorklet waveOut PCM\n"
                "19-Band Spectrum, 10-Band EQ, Playlist, and WAV Drop/Open/Export.",
                "About WinAmp 98",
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
        if (message == WM_TIMER && wParam == TIMER_UI_ID) {
            if (m_playing && !m_paused) {
                m_marqueeOffset++;
                Invalidate(FALSE);
            }
            return 0;
        }
        if (message == WM_LBUTTONDOWN) {
            HandleMouseDown((short)LOWORD(lParam), (short)HIWORD(lParam));
            return 0;
        }
        if (message == WM_LBUTTONDBLCLK) {
            int x = (short)LOWORD(lParam), y = (short)HIWORD(lParam);
            if (m_showPl) {
                int py = DECK_H + (m_showEq ? EQ_H : 0);
                if (PtInBox(x, y, 8, py + 18, 336, 96)) {
                    int rowH = 15;
                    int maxVis = (96 - 4) / rowH;
                    int startIdx = (m_selectedIdx >= maxVis) ? (m_selectedIdx - maxVis + 1) : 0;
                    int idx = startIdx + (y - (py + 20)) / rowH;
                    if (idx >= 0 && idx < m_trackCount) PlayTrackAt(idx);
                    return 0;
                }
            }
            return 0;
        }
        if (message == WM_MOUSEMOVE) {
            if (m_dragTarget != DRAG_NONE) {
                UpdateDrag((short)LOWORD(lParam), (short)HIWORD(lParam));
            }
            return 0;
        }
        if (message == WM_LBUTTONUP) {
            m_dragTarget = DRAG_NONE;
            if (m_pressedBtn) {
                m_pressedBtn = 0;
                Invalidate(FALSE);
            }
            return 0;
        }
        if (message == WM_KEYDOWN) {
            int vk = (int)wParam;
            if (vk == 'Z') SwitchTrack(-1);
            else if (vk == 'X') StartPlayback();
            else if (vk == 'C' || vk == ' ') PausePlayback();
            else if (vk == 'V') StopPlayback();
            else if (vk == 'B') SwitchTrack(1);
            else if (vk == 'S') { m_shuffle = !m_shuffle; Invalidate(FALSE); }
            else if (vk == 'R') { m_repeat = !m_repeat; Invalidate(FALSE); }
            else if (vk == VK_UP)   { m_volume = clampi(m_volume + 5, 0, 100); Invalidate(FALSE); }
            else if (vk == VK_DOWN) { m_volume = clampi(m_volume - 5, 0, 100); Invalidate(FALSE); }
            else if (vk == VK_RIGHT) {
                u32 tot = CurrentTotalSamples();
                m_samplePos = (m_samplePos + SAMPLE_RATE * 5) % (tot ? tot : SAMPLE_RATE);
                Invalidate(FALSE);
            } else if (vk == VK_LEFT) {
                m_samplePos = (m_samplePos > SAMPLE_RATE * 5) ? (m_samplePos - SAMPLE_RATE * 5) : 0;
                Invalidate(FALSE);
            }
            return 0;
        }
        if (message == WM_DROPFILES) {
            HDROP hDrop = (HDROP)wParam;
            WCHAR wpath[260];
            UINT n = DragQueryFileW(hDrop, 0, wpath, 260);
            if (n > 0) {
                char pathBuf[260];
                UINT i = 0;
                for (; i < n && i < 259 && wpath[i]; i++) pathBuf[i] = (char)(wpath[i] & 0xFF);
                pathBuf[i] = '\0';
                LoadWavFromPath(pathBuf);
            }
            DragFinish(hDrop);
            return 0;
        }
        if (message == WM_DESTROY) {
            ::KillTimer(m_hWnd, TIMER_UI_ID);
            StopPlayback();
            if (m_fontSmall) DeleteObject(m_fontSmall);
            if (m_fontMono)  DeleteObject(m_fontMono);
            PostQuitMessage(0);
            return 0;
        }
        return CFrameWnd::WindowProc(message, wParam, lParam);
    }

    DECLARE_MESSAGE_MAP()
};

BEGIN_MESSAGE_MAP(CWinampWnd, CFrameWnd)
    ON_WM_CREATE()
    ON_WM_PAINT()
END_MESSAGE_MAP()

class CWinampApp : public CWinApp {
public:
    CWinampWnd m_frame;
    CWinampApp() : CWinApp("WinAmp 98") {}

    virtual BOOL InitInstance() override {
        WNDCLASSA wc;
        ZeroMemory(&wc, sizeof(wc));
        wc.style         = CS_HREDRAW | CS_VREDRAW | CS_DBLCLKS;
        wc.lpfnWndProc   = AfxWndProc;
        wc.hInstance     = GetModuleHandleA(0);
        wc.hCursor       = ::LoadCursorA(0, (LPCSTR)32512);
        wc.hbrBackground = (HBRUSH)GetStockObject(BLACK_BRUSH);
        wc.lpszClassName = "Win32Winamp98MfcClass";
        if (!::RegisterClassA(&wc)) return FALSE;

        int initH = DECK_H + EQ_H + PL_H + 52;
        if (!m_frame.Create(
            "Win32Winamp98MfcClass",
            "WinAmp 98 (WASM)",
            WS_OVERLAPPEDWINDOW | WS_VISIBLE,
            180, 50, WIN_CLIENT_W + 10, initH,
            NULL, NULL, WS_EX_ACCEPTFILES
        )) {
            return FALSE;
        }
        m_pMainWnd = &m_frame;
        m_frame.ShowWindow(SW_SHOW);
        m_frame.UpdateWindow();
        return TRUE;
    }
};

static CWinampApp theApp;

extern "C" void __wasm_call_ctors(void);

extern "C" __attribute__((export_name("WinMain")))
int WINAPI WinMain(HINSTANCE, HINSTANCE, LPSTR, int) {
    __wasm_call_ctors();
    if (!theApp.InitInstance()) return 1;
    return 0;
}
