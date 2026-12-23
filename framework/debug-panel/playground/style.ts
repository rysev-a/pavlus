export const css = `
:host{all:initial}
*{box-sizing:border-box}
dialog{color-scheme:light;width:min(1440px,96vw);height:min(880px,94dvh);border:1px solid #cfd9ec;border-radius:16px;padding:0;color:#142747;background:white;font:14px/1.45 system-ui,sans-serif;box-shadow:0 12px 64px #07194236}
dialog::backdrop{background:#0d1b35a6}
#lab{display:flex;flex-direction:column;height:100%}
header,footer,.tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
header,footer{padding:14px 18px;border-bottom:1px solid #dfe6f2}
header strong{color:#2357d8;margin-right:auto;font-size:17px}
footer{border-top:1px solid #dfe6f2}
button,input,select,textarea{font:inherit;color:inherit;background:white;border:1px solid #cdd9ee;border-radius:7px;min-width:0;max-width:100%;padding:7px 10px}
button,summary,select{cursor:pointer;font-weight:600}
button:hover,summary:hover{background:#eef4ff}
.primary{color:white;background:#2357d8}.primary:hover{background:#163891}
main{flex:1;min-height:0;display:grid;grid-template-columns:28% 42% 30%;overflow:auto}
section{min-width:0;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:12px}
section>*{flex-shrink:0}
label{display:grid;gap:5px;font-weight:650}
textarea,pre{font:12px/1.55 ui-monospace,monospace;width:100%;resize:vertical;tab-size:2}
textarea{background:#f7faff}
.preview{background:#f0f4fb}
iframe{flex:1;width:100%;min-height:260px;background:white;border:1px solid #cdd9ee;border-radius:10px}
pre{background:#112039;color:#dcf4ff;white-space:pre-wrap;overflow-wrap:anywhere;padding:10px;border-radius:8px;max-height:300px;overflow:auto}
small{color:#526789;font-size:12px}
.reply{text-align:left;color:#006a59;background:#ecfaf6}
.error{color:#982231;background:#fff2ee;padding:10px;overflow-wrap:anywhere}
@media(max-width:850px){main{display:block}section{overflow:visible}iframe{min-height:420px}footer input{width:125px}}
`;
