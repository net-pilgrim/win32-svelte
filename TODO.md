# 📋 win32-svelte — Project Board

All open work items are tracked as GitHub Issues and organised on the project board:

**👉 [win32-svelte Roadmap — GitHub Project](https://github.com/users/net-pilgrim/projects/1)**

**👉 [All Issues](https://github.com/net-pilgrim/win32-svelte/issues)**

---

## 🔮 Upcoming Ideas & Roadmap

### VB6 Source-to-Web Migration Toolkit
- **`.frm` Form Deserializer**: Parse VB6 ASCII `.frm` definitions (`Begin VB.Form ... End`), converting twips to pixels (`twips / 15`) and mapping controls (`VB.CommandButton`, `VB.TextBox`, `VB.Label`, `VB.Frame`, `VB.CheckBox`, etc.) directly into `win32-svelte` windows and controls.
- **VB6 Micro-Runtime**: Expose classic VB6 property proxies (`.Text`, `.Caption`, `.Enabled`, `.Visible`) and global helper functions (`MsgBox`, `InputBox`, `Val`, `Str`, `Mid`, `Left`, `Right`, `DoEvents`).
- **Event Wiring**: Map VB6 event procedures (`Sub Form_Load`, `Sub <Control>_Click`, `Sub <Control>_Change`) to `WM_INITDIALOG`, `BN_CLICKED`, and `EN_CHANGE` messages.

To add a new idea: open a GitHub issue. The board picks it up automatically.  
To mark something done: close the issue.
