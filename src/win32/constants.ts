// Win32 Messages
export const WM_NULL = 0x0000;
export const WM_CREATE = 0x0001;
export const WM_DESTROY = 0x0002;
export const WM_MOVE = 0x0003;
export const WM_SIZE = 0x0005;
export const WM_ACTIVATE = 0x0006;
export const WM_SETFOCUS = 0x0007;
export const WM_KILLFOCUS = 0x0008;
export const WM_ENABLE = 0x000a;
export const WM_SETTEXT = 0x000c;
export const WM_GETTEXT = 0x000d;
export const WM_GETTEXTLENGTH = 0x000e;
export const WM_PAINT = 0x000f;
export const WM_CLOSE = 0x0010;
export const WM_QUIT = 0x0012;
export const WM_SHOWWINDOW = 0x0018;

// Non-client messages
export const WM_NCCREATE = 0x0081;
export const WM_NCDESTROY = 0x0082;
export const WM_NCCALCSIZE = 0x0083;
export const WM_NCHITTEST = 0x0084;
export const WM_NCPAINT = 0x0085;
export const WM_NCACTIVATE = 0x0086;
export const WM_NCLBUTTONDOWN = 0x00a1;
export const WM_NCLBUTTONUP = 0x00a2;

// Keyboard & mouse
export const WM_KEYDOWN = 0x0100;
export const WM_KEYUP = 0x0101;
export const WM_CHAR = 0x0102;
export const WM_INITDIALOG = 0x0110;
export const WM_COMMAND = 0x0111;
export const WM_TIMER = 0x0113;
export const WM_DROPFILES = 0x0233;
export const WM_MOUSEMOVE = 0x0200;
export const WM_LBUTTONDOWN = 0x0201;
export const WM_LBUTTONUP = 0x0202;
export const WM_LBUTTONDBLCLK = 0x0203;
export const WM_RBUTTONDOWN = 0x0204;
export const WM_RBUTTONUP = 0x0205;
export const WM_RBUTTONDBLCLK = 0x0206;
export const WM_MBUTTONDOWN = 0x0207;
export const WM_MBUTTONUP = 0x0208;
export const WM_MBUTTONDBLCLK = 0x0209;

// Mouse key flags (wParam for mouse messages)
export const MK_LBUTTON = 0x0001;
export const MK_RBUTTON = 0x0002;
export const MK_SHIFT = 0x0004;
export const MK_CONTROL = 0x0008;
export const MK_MBUTTON = 0x0010;

// Hit test return codes
export const HTERROR = -2;
export const HTTRANSPARENT = -1;
export const HTNOWHERE = 0;
export const HTCLIENT = 1;
export const HTCAPTION = 2;
export const HTSYSMENU = 3;
export const HTGROWBOX = 4;
export const HTSIZE = HTGROWBOX;
export const HTMENU = 5;
export const HTHSCROLL = 6;
export const HTVSCROLL = 7;
export const HTMINBUTTON = 8;
export const HTMAXBUTTON = 9;
export const HTLEFT = 10;
export const HTRIGHT = 11;
export const HTTOP = 12;
export const HTTOPLEFT = 13;
export const HTTOPRIGHT = 14;
export const HTBOTTOM = 15;
export const HTBOTTOMLEFT = 16;
export const HTBOTTOMRIGHT = 17;
export const HTBORDER = 18;
export const HTCLOSE = 20;

// Window Styles (WS_*)
export const WS_OVERLAPPED = 0x00000000;
export const WS_POPUP = 0x80000000;
export const WS_CHILD = 0x40000000;
export const WS_MINIMIZE = 0x20000000;
export const WS_VISIBLE = 0x10000000;
export const WS_DISABLED = 0x08000000;
export const WS_CLIPSIBLINGS = 0x04000000;
export const WS_CLIPCHILDREN = 0x02000000;
export const WS_MAXIMIZE = 0x01000000;
export const WS_CAPTION = 0x00c00000;     // WS_BORDER | WS_DLGFRAME
export const WS_BORDER = 0x00800000;
export const WS_DLGFRAME = 0x00400000;
export const WS_VSCROLL = 0x00200000;
export const WS_HSCROLL = 0x00100000;
export const WS_SYSMENU = 0x00080000;
export const WS_THICKFRAME = 0x00040000;
export const WS_MINIMIZEBOX = 0x00020000;
export const WS_MAXIMIZEBOX = 0x00010000;
export const WS_GROUP = 0x00020000;
export const WS_TABSTOP = 0x00010000;

export const WS_OVERLAPPEDWINDOW = (
  WS_OVERLAPPED |
  WS_CAPTION |
  WS_SYSMENU |
  WS_THICKFRAME |
  WS_MINIMIZEBOX |
  WS_MAXIMIZEBOX
);

// Extended Window Styles (WS_EX_*)
export const WS_EX_ACCEPTFILES = 0x00000010;
export const DRAGQUERY_ALLFILES = 0xffffffff;

// ShowWindow commands (SW_*)
export const SW_HIDE = 0;
export const SW_SHOWNORMAL = 1;
export const SW_SHOWMINIMIZED = 2;
export const SW_SHOWMAXIMIZED = 3;
export const SW_MAXIMIZE = 3;
export const SW_SHOWNOACTIVATE = 4;
export const SW_SHOW = 5;
export const SW_MINIMIZE = 6;
export const SW_SHOWMINNOACTIVE = 7;
export const SW_SHOWNA = 8;
export const SW_RESTORE = 9;

// Button Notifications & Styles
export const BS_PUSHBUTTON = 0x00000000;
export const BS_DEFPUSHBUTTON = 0x00000001;
export const BS_CHECKBOX = 0x00000002;
export const BS_AUTOCHECKBOX = 0x00000003;
export const BS_RADIOBUTTON = 0x00000004;
export const BS_GROUPBOX = 0x00000007;
export const BS_AUTORADIOBUTTON = 0x00000009;

export const BN_CLICKED = 0;
export const BN_PAINT = 1;
export const BN_HILITE = 2;
export const BN_UNHILITE = 3;
export const BN_DISABLE = 4;
export const BN_DOUBLECLICKED = 5;
export const BN_RIGHTCLICK = 10;

// Button Messages & States
export const BM_GETCHECK = 0x00f0;
export const BM_SETCHECK = 0x00f1;
export const BST_UNCHECKED = 0;
export const BST_CHECKED = 1;
export const BST_INDETERMINATE = 2;

// Combobox Messages & Notifications
export const CB_ADDSTRING = 0x0143;
export const CB_SETCURSEL = 0x014e;
export const CB_GETCURSEL = 0x0147;
export const CB_GETLBTEXT = 0x0148;
export const CBN_SELCHANGE = 1;

// Listbox Messages & Notifications
export const LB_ADDSTRING = 0x0180;
export const LB_INSERTSTRING = 0x0182;
export const LB_RESETCONTENT = 0x0184;
export const LB_SETCURSEL = 0x0186;
export const LB_GETCURSEL = 0x0188;
export const LB_GETTEXT = 0x0189;
export const LB_GETCOUNT = 0x018b;
export const LBN_SELCHANGE = 1;
export const LBN_DBLCLK = 2;

// Progress Bar Messages (msctls_progress32)
export const PBM_SETRANGE = 0x0401;
export const PBM_SETPOS = 0x0402;
export const PBM_DELTAPOS = 0x0403;
export const PBM_SETSTEP = 0x0404;
export const PBM_STEPIT = 0x0405;

// Trackbar / Slider Messages (msctls_trackbar32)
export const TBM_GETPOS = 0x0400;
export const TBM_SETPOS = 0x0405;
export const TBM_SETRANGE = 0x0406;
export const TB_THUMBPOSITION = 4;
export const TB_THUMBTRACK = 5;

// Edit Notifications & Styles
export const ES_LEFT = 0x0000;
export const ES_CENTER = 0x0001;
export const ES_RIGHT = 0x0002;
export const ES_MULTILINE = 0x0004;
export const ES_UPPERCASE = 0x0008;
export const ES_LOWERCASE = 0x0010;
export const ES_PASSWORD = 0x0020;
export const ES_AUTOVSCROLL = 0x0040;
export const ES_AUTOHSCROLL = 0x0080;
export const ES_NOHIDESEL = 0x0100;
export const ES_READONLY = 0x0800;
export const EN_CHANGE = 0x0300;
export const EN_UPDATE = 0x0400;

// Static Styles
export const SS_LEFT = 0x00000000;
export const SS_CENTER = 0x00000001;
export const SS_RIGHT = 0x00000002;
export const SS_ICON = 0x00000003;
export const SS_NOPREFIX = 0x00000080;
export const SS_ETCHEDHORZ = 0x00000010;
export const SS_ETCHEDFRAME = 0x00000012;

// Dialog Styles (DS_*)
export const DS_3DLOOK = 0x0004;
export const DS_FIXEDSYS = 0x0008;
export const DS_SETFONT = 0x0040;
export const DS_MODALFRAME = 0x0080;
export const DS_NOIDLEMSG = 0x0100;
export const DS_SETFOREGROUND = 0x0200;
export const DS_CONTROL = 0x0400;
export const DS_CENTER = 0x0800;
export const DS_CENTERMOUSE = 0x1000;
export const DS_CONTEXTHELP = 0x2000;
export const DS_SHELLFONT = DS_SETFONT | DS_FIXEDSYS;

// MessageBox flags
export const MB_OK = 0x00000000;
export const MB_OKCANCEL = 0x00000001;
export const MB_ABORTRETRYIGNORE = 0x00000002;
export const MB_YESNOCANCEL = 0x00000003;
export const MB_YESNO = 0x00000004;
export const MB_RETRYCANCEL = 0x00000005;

export const MB_ICONHAND = 0x00000010;
export const MB_ICONQUESTION = 0x00000020;
export const MB_ICONEXCLAMATION = 0x00000030;
export const MB_ICONASTERISK = 0x00000040;
export const MB_ICONWARNING = MB_ICONEXCLAMATION;
export const MB_ICONERROR = MB_ICONHAND;
export const MB_ICONINFORMATION = MB_ICONASTERISK;

export const MB_DEFBUTTON1 = 0x00000000;
export const MB_DEFBUTTON2 = 0x00000100;
export const MB_DEFBUTTON3 = 0x00000200;
export const MB_DEFBUTTON4 = 0x00000300;


// Dialog Box Return Values & Control IDs
export const IDOK = 1;
export const IDCANCEL = 2;
export const IDABORT = 3;
export const IDRETRY = 4;
export const IDIGNORE = 5;
export const IDYES = 6;
export const IDNO = 7;
export const IDCLOSE = 8;
export const IDHELP = 9;
export const IDC_STATIC = -1;

// Menu Flags (MF_*)
export const MF_STRING = 0x00000000;
export const MF_POPUP = 0x00000010;
export const MF_SEPARATOR = 0x00000800;
export const MF_DISABLED = 0x00000002;
export const MF_GRAYED = 0x00000001;
export const MF_CHECKED = 0x00000008;
export const MF_UNCHECKED = 0x00000000;
export const MF_BYCOMMAND = 0x00000000;
export const MF_BYPOSITION = 0x00000400;

// DrawText Format Flags (DT_*)
export const DT_TOP = 0x00000000;
export const DT_LEFT = 0x00000000;
export const DT_CENTER = 0x00000001;
export const DT_RIGHT = 0x00000002;
export const DT_VCENTER = 0x00000004;
export const DT_BOTTOM = 0x00000008;
export const DT_WORDBREAK = 0x00000010;
export const DT_SINGLELINE = 0x00000020;
export const DT_EXPANDTABS = 0x00000040;
export const DT_TABSTOP = 0x00000080;
export const DT_NOCLIP = 0x00000100;
export const DT_EXTERNALLEADING = 0x00000200;
export const DT_CALCRECT = 0x00000400;
export const DT_NOPREFIX = 0x00000800;
export const DT_INTERNAL = 0x00001000;

// Helpers
export function LOWORD(l: number): number {
  return l & 0xffff;
}

export function HIWORD(l: number): number {
  return (l >> 16) & 0xffff;
}

export function MAKELPARAM(l: number, h: number): number {
  return ((h & 0xffff) << 16) | (l & 0xffff);
}

export function MAKEWPARAM(l: number, h: number): number {
  return ((h & 0xffff) << 16) | (l & 0xffff);
}

// ==========================================
// COMCTL32 (Common Controls) Class Names
// ==========================================
export const STATUSCLASSNAME = "msctls_statusbar32";
export const WC_TABCONTROL = "SysTabControl32";
export const WC_TREEVIEW = "SysTreeView32";
export const WC_LISTVIEW = "SysListView32";
export const PROGRESS_CLASS = "msctls_progress32";
export const TRACKBAR_CLASS = "msctls_trackbar32";
export const WC_LINK = "SysLink";
export const WC_MONACO = "MONACO_EDIT";

// WM_NOTIFY & Common Notifications
export const WM_NOTIFY = 0x004e;
export const NM_OUTOFMEMORY = -1;
export const NM_CLICK = -2;
export const NM_DBLCLK = -3;
export const NM_RETURN = -4;
export const NM_RCLICK = -5;

// Status Bar Messages (msctls_statusbar32)
export const SB_SETTEXT = 0x0401;
export const SB_GETTEXT = 0x0402;
export const SB_GETTEXTLENGTH = 0x0403;
export const SB_SETPARTS = 0x0404;
export const SB_GETPARTS = 0x0406;
export const SB_SIMPLE = 0x0409;
export const SBARS_SIZEGRIP = 0x0100;

// Tab Control Messages & Notifications (SysTabControl32)
export const TCM_GETITEMCOUNT = 0x1304;
export const TCM_GETITEM = 0x1305;
export const TCM_SETITEM = 0x1306;
export const TCM_INSERTITEM = 0x1307;
export const TCM_DELETEITEM = 0x1308;
export const TCM_DELETEALLITEMS = 0x1309;
export const TCM_GETCURSEL = 0x130b;
export const TCM_SETCURSEL = 0x130c;
export const TCN_SELCHANGE = -551;
export const TCN_SELCHANGING = -552;

// Tree View Messages & Notifications (SysTreeView32)
export const TVM_INSERTITEM = 0x1100;
export const TVM_DELETEITEM = 0x1101;
export const TVM_EXPAND = 0x1102;
export const TVM_GETITEM = 0x110c;
export const TVM_SETITEM = 0x110d;
export const TVM_SELECTITEM = 0x110b;
export const TVM_GETCOUNT = 0x1105;
export const TVN_SELCHANGED = -402;
export const TVN_ITEMEXPANDED = -406;
export const TVE_COLLAPSE = 0x0001;
export const TVE_EXPAND = 0x0002;
export const TVE_TOGGLE = 0x0003;
export const TVI_ROOT = 0xffff0000;

// List View Styles, Messages & Notifications (SysListView32)
export const LVS_ICON = 0x0000;
export const LVS_REPORT = 0x0001;
export const LVS_SMALLICON = 0x0002;
export const LVS_LIST = 0x0003;
export const LVS_SINGLESEL = 0x0004;
export const LVS_SHOWSELALWAYS = 0x0008;

export const LVM_GETITEMCOUNT = 0x1004;
export const LVM_INSERTITEM = 0x1007;
export const LVM_DELETEITEM = 0x1008;
export const LVM_DELETEALLITEMS = 0x1009;
export const LVM_GETITEMTEXT = 0x102d;
export const LVM_SETITEMTEXT = 0x102e;
export const LVM_INSERTCOLUMN = 0x101b;
export const LVM_DELETECOLUMN = 0x101c;
export const LVM_SETITEMSTATE = 0x102b;
export const LVM_GETNEXTITEM = 0x100c;
export const LVN_ITEMCHANGED = -101;

// Monaco Code Editor Control Messages & Notifications (MONACO_EDIT)
export const MCM_SETLANGUAGE = 0x1501;
export const MCM_GETLANGUAGE = 0x1502;
export const MCM_SETTHEME = 0x1503;
export const MCM_GETTHEME = 0x1504;
export const MCM_SETWORDWRAP = 0x1505;
export const MCM_SETMINIMAP = 0x1506;
export const MCM_SETFONTSIZE = 0x1507;
export const MCM_SETREADONLY = 0x1508;
export const MCM_TRIGGERACTION = 0x1509;
export const MCM_GOTOLINE = 0x150a;
export const MCM_FORMATDOCUMENT = 0x150b;
export const MCN_CURSORCHANGE = -601;
export const MCN_SAVE = -602;
export const MCN_RUN = -603;

// Win32 File Constants (kernel32.dll)
export const GENERIC_READ = 0x80000000;
export const GENERIC_WRITE = 0x40000000;
export const GENERIC_EXECUTE = 0x20000000;
export const GENERIC_ALL = 0x10000000;

export const FILE_SHARE_READ = 0x00000001;
export const FILE_SHARE_WRITE = 0x00000002;
export const FILE_SHARE_DELETE = 0x00000004;

export const CREATE_NEW = 1;
export const CREATE_ALWAYS = 2;
export const OPEN_EXISTING = 3;
export const OPEN_ALWAYS = 4;
export const TRUNCATE_EXISTING = 5;

export const FILE_ATTRIBUTE_READONLY = 0x00000001;
export const FILE_ATTRIBUTE_HIDDEN = 0x00000002;
export const FILE_ATTRIBUTE_SYSTEM = 0x00000004;
export const FILE_ATTRIBUTE_DIRECTORY = 0x00000010;
export const FILE_ATTRIBUTE_ARCHIVE = 0x00000020;
export const FILE_ATTRIBUTE_NORMAL = 0x00000080;

export const FILE_BEGIN = 0;
export const FILE_CURRENT = 1;
export const FILE_END = 2;

export const INVALID_HANDLE_VALUE = -1;
export const INVALID_FILE_SIZE = 0xffffffff;

// Win32 Print Constants (winspool.drv / gdi32.dll)
export const PD_ALLPAGES = 0x00000000;
export const PD_SELECTION = 0x00000001;
export const PD_PAGENUMS = 0x00000002;
export const PD_NOSELECTION = 0x00000004;
export const PD_NOPAGENUMS = 0x00000008;
export const PD_COLLATE = 0x00000010;
export const PD_PRINTTOFILE = 0x00000020;
export const PD_PRINTSETUP = 0x00000040;
export const PD_RETURNDC = 0x00000100;
export const PD_RETURNDEFAULT = 0x00000400;

export const SP_ERROR = -1;
export const SP_APPABORT = -2;
export const SP_USERABORT = -3;
export const SP_OUTOFDISK = -4;
export const SP_OUTOFMEMORY = -5;

// Win32 ODBC Constants (odbc32.dll)
export const SQL_SUCCESS = 0;
export const SQL_SUCCESS_WITH_INFO = 1;
export const SQL_NO_DATA = 100;
export const SQL_ERROR = -1;
export const SQL_INVALID_HANDLE = -2;
export const SQL_STILL_EXECUTING = 2;
export const SQL_NEED_DATA = 99;

// Handle Types
export const SQL_HANDLE_ENV = 1;
export const SQL_HANDLE_DBC = 2;
export const SQL_HANDLE_STMT = 3;
export const SQL_HANDLE_DESC = 4;

// Environment Attributes
export const SQL_ATTR_ODBC_VERSION = 200;
export const SQL_OV_ODBC3 = 3;
export const SQL_OV_ODBC2 = 2;

// Driver Connection Options
export const SQL_DRIVER_NOPROMPT = 0;
export const SQL_DRIVER_COMPLETE = 1;
export const SQL_DRIVER_PROMPT = 2;
export const SQL_DRIVER_COMPLETE_REQUIRED = 3;

// Data Types
export const SQL_UNKNOWN_TYPE = 0;
export const SQL_CHAR = 1;
export const SQL_NUMERIC = 2;
export const SQL_DECIMAL = 3;
export const SQL_INTEGER = 4;
export const SQL_SMALLINT = 5;
export const SQL_FLOAT = 6;
export const SQL_REAL = 7;
export const SQL_DOUBLE = 8;
export const SQL_DATETIME = 9;
export const SQL_VARCHAR = 12;
export const SQL_TYPE_DATE = 91;
export const SQL_TYPE_TIME = 92;
export const SQL_TYPE_TIMESTAMP = 93;

// Nullability
export const SQL_NO_NULLS = 0;
export const SQL_NULLABLE = 1;
export const SQL_NULLABLE_UNKNOWN = 2;

// ==========================================
// COM / DCOM & OLE Automation
// ==========================================

// Standard HRESULT Constants
export const S_OK = 0x00000000;
export const S_FALSE = 0x00000001;
export const E_UNEXPECTED = 0x8000ffff | 0;
export const E_NOTIMPL = 0x80004001 | 0;
export const E_OUTOFMEMORY = 0x8007000e | 0;
export const E_INVALIDARG = 0x80070057 | 0;
export const E_NOINTERFACE = 0x80004002 | 0;
export const E_POINTER = 0x80004003 | 0;
export const E_HANDLE = 0x80070006 | 0;
export const E_ABORT = 0x80004004 | 0;
export const E_FAIL = 0x80004005 | 0;
export const E_ACCESSDENIED = 0x80070005 | 0;

export const CLASS_E_NOAGGREGATION = 0x80040110 | 0;
export const CLASS_E_CLASSNOTAVAILABLE = 0x80040111 | 0;
export const REGDB_E_CLASSNOTREG = 0x80040154 | 0;
export const CO_E_NOTINITIALIZED = 0x800401f0 | 0;
export const CO_E_ALREADYINITIALIZED = 0x800401f1 | 0;
export const RPC_E_SERVERUNAVAILABLE = 0x80010108 | 0;

// Class Context (CLSCTX)
export const CLSCTX_INPROC_SERVER = 0x1;
export const CLSCTX_INPROC_HANDLER = 0x2;
export const CLSCTX_LOCAL_SERVER = 0x4;
export const CLSCTX_INPROC = 0x3;
export const CLSCTX_REMOTE_SERVER = 0x10;
export const CLSCTX_SERVER = 0x15;
export const CLSCTX_ALL = 0x17;

// Registration Flags (REGCLS)
export const REGCLS_SINGLEUSE = 0;
export const REGCLS_MULTIPLEUSE = 1;
export const REGCLS_MULTI_SEPARATE = 2;
export const REGCLS_SUSPENDED = 4;
export const REGCLS_SURROGATE = 8;

// Concurrency Model (COINIT)
export const COINIT_APARTMENTTHREADED = 0x2;
export const COINIT_MULTITHREADED = 0x0;
export const COINIT_DISABLE_OLE1DDE = 0x4;
export const COINIT_SPEED_OVER_MEMORY = 0x8;

// ==========================================
// Windows Registry (advapi32.dll / winreg.h)
// ==========================================

// Standard Root Hives (HKEY)
export const HKEY_CLASSES_ROOT = 0x80000000 | 0;
export const HKEY_CURRENT_USER = 0x80000001 | 0;
export const HKEY_LOCAL_MACHINE = 0x80000002 | 0;
export const HKEY_USERS = 0x80000003 | 0;
export const HKEY_PERFORMANCE_DATA = 0x80000004 | 0;
export const HKEY_CURRENT_CONFIG = 0x80000005 | 0;
export const HKEY_DYN_DATA = 0x80000006 | 0;

// Registry Value Types (REG_*)
export const REG_NONE = 0;
export const REG_SZ = 1;
export const REG_EXPAND_SZ = 2;
export const REG_BINARY = 3;
export const REG_DWORD = 4;
export const REG_DWORD_LITTLE_ENDIAN = 4;
export const REG_DWORD_BIG_ENDIAN = 5;
export const REG_LINK = 6;
export const REG_MULTI_SZ = 7;
export const REG_RESOURCE_LIST = 8;
export const REG_FULL_RESOURCE_DESCRIPTOR = 9;
export const REG_RESOURCE_REQUIREMENTS_LIST = 10;
export const REG_QWORD = 11;
export const REG_QWORD_LITTLE_ENDIAN = 11;

// Registry Access Rights (samDesired)
export const KEY_QUERY_VALUE = 0x0001;
export const KEY_SET_VALUE = 0x0002;
export const KEY_CREATE_SUB_KEY = 0x0004;
export const KEY_ENUMERATE_SUB_KEYS = 0x0008;
export const KEY_NOTIFY = 0x0010;
export const KEY_CREATE_LINK = 0x0020;
export const KEY_READ = 0x20019;
export const KEY_WRITE = 0x20006;
export const KEY_EXECUTE = 0x20019;
export const KEY_ALL_ACCESS = 0xF003F;

// Registry Disposition (lpdwDisposition)
export const REG_CREATED_NEW_KEY = 0x00000001;
export const REG_OPENED_EXISTING_KEY = 0x00000002;

// Registry System Error Codes
export const ERROR_SUCCESS = 0;
export const ERROR_FILE_NOT_FOUND = 2;
export const ERROR_ACCESS_DENIED = 5;
export const ERROR_INVALID_HANDLE = 6;
export const ERROR_INVALID_PARAMETER = 87;
export const ERROR_MORE_DATA = 234;
export const ERROR_NO_MORE_ITEMS = 259;

// ==========================================
// System Metrics (GetSystemMetrics / SM_*)
// ==========================================
export const SM_CXSCREEN = 0;
export const SM_CYSCREEN = 1;
export const SM_CXVSCROLL = 2;
export const SM_CYHSCROLL = 3;
export const SM_CYCAPTION = 4;
export const SM_CXBORDER = 5;
export const SM_CYBORDER = 6;
export const SM_CXDLGFRAME = 7;
export const SM_CXFIXEDFRAME = 7;
export const SM_CYDLGFRAME = 8;
export const SM_CYFIXEDFRAME = 8;
export const SM_CYVTHUMB = 9;
export const SM_CXHTHUMB = 10;
export const SM_CXICON = 11;
export const SM_CYICON = 12;
export const SM_CXCURSOR = 13;
export const SM_CYCURSOR = 14;
export const SM_CYMENU = 15;
export const SM_CXFULLSCREEN = 16;
export const SM_CYFULLSCREEN = 17;
export const SM_CYKANJIWINDOW = 18;
export const SM_MOUSEPRESENT = 19;
export const SM_CYVSCROLL = 20;
export const SM_CXHSCROLL = 21;
export const SM_DEBUG = 22;
export const SM_SWAPBUTTON = 23;
export const SM_CXMIN = 28;
export const SM_CYMIN = 29;
export const SM_CXSIZE = 30;
export const SM_CYSIZE = 31;
export const SM_CXFRAME = 32;
export const SM_CXSIZEFRAME = 32;
export const SM_CYFRAME = 33;
export const SM_CYSIZEFRAME = 33;
export const SM_CXMINTRACK = 34;
export const SM_CYMINTRACK = 35;
export const SM_CXDOUBLECLK = 36;
export const SM_CYDOUBLECLK = 37;
export const SM_CXICONSPACING = 38;
export const SM_CYICONSPACING = 39;
export const SM_MENUDROPALIGNMENT = 40;
export const SM_PENWINDOWS = 41;
export const SM_DBCSENABLED = 42;
export const SM_CMOUSEBUTTONS = 43;
export const SM_SECURE = 44;
export const SM_CXEDGE = 45;
export const SM_CYEDGE = 46;
export const SM_CXMINSPACING = 47;
export const SM_CYMINSPACING = 48;
export const SM_CXSMICON = 49;
export const SM_CYSMICON = 50;
export const SM_CYSMCAPTION = 51;
export const SM_CXSMSIZE = 52;
export const SM_CYSMSIZE = 53;
export const SM_CXMENUSIZE = 54;
export const SM_CYMENUSIZE = 55;
export const SM_ARRANGE = 56;
export const SM_CXMINIMIZED = 57;
export const SM_CYMINIMIZED = 58;
export const SM_CXMAXTRACK = 59;
export const SM_CYMAXTRACK = 60;
export const SM_CXMAXIMIZED = 61;
export const SM_CYMAXIMIZED = 62;
export const SM_NETWORK = 63;
export const SM_CLEANBOOT = 67;
export const SM_CXDRAG = 68;
export const SM_CYDRAG = 69;
export const SM_SHOWSOUNDS = 70;
export const SM_CXMENUCHECK = 71;
export const SM_CYMENUCHECK = 72;
export const SM_SLOWMACHINE = 73;
export const SM_MIDEASTENABLED = 74;
export const SM_MOUSEWHEELPRESENT = 75;
export const SM_XVIRTUALSCREEN = 76;
export const SM_YVIRTUALSCREEN = 77;
export const SM_CXVIRTUALSCREEN = 78;
export const SM_CYVIRTUALSCREEN = 79;
export const SM_CMONITORS = 80;
export const SM_SAMEDISPLAYFORMAT = 81;
export const SM_CMETRICS = 83;

// ==========================================
// Class Styles (CS_*)
// ==========================================
export const CS_VREDRAW = 0x0001;
export const CS_HREDRAW = 0x0002;
export const CS_DBLCLKS = 0x0008;
export const CS_OWNDC = 0x0020;
export const CS_CLASSDC = 0x0040;
export const CS_PARENTDC = 0x0080;
export const CS_NOCLOSE = 0x0200;
export const CS_SAVEBITS = 0x0800;
export const CS_BYTEALIGNCLIENT = 0x1000;
export const CS_BYTEALIGNWINDOW = 0x2000;
export const CS_GLOBALCLASS = 0x4000;

// Window Coordinate Defaults
export const CW_USEDEFAULT = -2147483648;

// ==========================================
// Multimedia Audio / PlaySound Flags (SND_*)
// ==========================================
export const SND_SYNC = 0x00000000;
export const SND_ASYNC = 0x00000001;
export const SND_NODEFAULT = 0x00000002;
export const SND_MEMORY = 0x00000004;
export const SND_LOOP = 0x00000008;
export const SND_NOSTOP = 0x00000010;
export const SND_NOWAIT = 0x00002000;
export const SND_ALIAS = 0x00010000;
export const SND_FILENAME = 0x00020000;
export const SND_RESOURCE = 0x00040004;
export const SND_PURGE = 0x00000040;
export const SND_APPLICATION = 0x00000080;





