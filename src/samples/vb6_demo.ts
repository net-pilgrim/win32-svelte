import { LoadVBForm } from "../win32/vb6";

export const SAMPLE_VB6_FRM = `VERSION 5.00
Begin VB.Form frmVB6Demo 
   Caption         =   "VB6 Counter & Text Utility"
   ClientHeight    =   3800
   ClientLeft      =   60
   ClientTop       =   345
   ClientWidth     =   5200
   Begin VB.TextBox txtNumber 
      Height          =   360
      Left            =   240
      TabIndex        =   0
      Text            =   "10"
      Top             =   360
      Width           =   2000
   End
   Begin VB.CommandButton cmdAdd 
      Caption         =   "Add 1"
      Height          =   375
      Left            =   2400
      TabIndex        =   1
      Top             =   360
      Width           =   1200
   End
   Begin VB.CommandButton cmdDouble 
      Caption         =   "Double"
      Height          =   375
      Left            =   3720
      TabIndex        =   2
      Top             =   360
      Width           =   1200
   End
   Begin VB.TextBox txtMessage 
      Height          =   360
      Left            =   240
      TabIndex        =   3
      Text            =   "Visual Basic 6.0"
      Top             =   960
      Width           =   3200
   End
   Begin VB.CommandButton cmdUpper 
      Caption         =   "UCase"
      Height          =   375
      Left            =   3600
      TabIndex        =   4
      Top             =   960
      Width           =   1320
   End
   Begin VB.Label lblStatus 
      Caption         =   "Status: Ready"
      Height          =   255
      Left            =   240
      TabIndex        =   5
      Top             =   1600
      Width           =   4600
   End
   Begin VB.CommandButton cmdMsg 
      Caption         =   "Show MsgBox"
      Height          =   375
      Left            =   240
      TabIndex        =   6
      Top             =   2000
      Width           =   1800
   End
End
Attribute VB_Name = "frmVB6Demo"

Private Sub Form_Load()
    lblStatus.Caption = "Status: Form loaded from raw .FRM!"
End Sub

Private Sub cmdAdd_Click()
    Dim valNum As Long
    valNum = Val(txtNumber.Text) + 1
    txtNumber.Text = Str(valNum)
    lblStatus.Caption = "Status: Incremented number to " & Str(valNum)
End Sub

Private Sub cmdDouble_Click()
    Dim valNum As Long
    valNum = Val(txtNumber.Text) * 2
    txtNumber.Text = Str(valNum)
    lblStatus.Caption = "Status: Doubled number to " & Str(valNum)
End Sub

Private Sub cmdUpper_Click()
    txtMessage.Text = UCase(txtMessage.Text)
    lblStatus.Caption = "Status: Converted text to uppercase"
End Sub

Private Sub cmdMsg_Click()
    MsgBox "Hello from Visual Basic 6.0 in the browser!", vbInformation, "VB6 Demo"
End Sub
`;

export function StartVB6Demo(x = 220, y = 120) {
  return LoadVBForm(SAMPLE_VB6_FRM, { x, y });
}
