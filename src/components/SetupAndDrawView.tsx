import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  FileSpreadsheet,
  Sliders,
  Shuffle,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Tv,
  GripVertical,
  Sparkles,
  Copy,
  Check,
  ExternalLink,
  Code2,
} from "lucide-react";
import { Account, AppState, ImportValidationReport, TournamentConfig, canDo } from "../types";
import { apiPost, getApiBase } from "../api";
import { getGameTheme } from "../theme";
import { useExternalLink } from "./ExternalLinkGuard";
import { TacticalOptic } from "./fragma/TacticalGlass";

interface Props {
  state: AppState;
  user: Account;
}

const APPS_SCRIPT_CODE = `// PEC GOOGLE FORM FACTORY — Dán vào script.google.com -> Deploy -> Web App (Anyone)
// Không thu thập MSSV; ô Khoa cho phép tự nhập (không bắt buộc).
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var title = "ĐĂNG KÝ GIẢI ĐẤU: " + (data.tournamentName || "Phenikaa Esports Club");
    var discipline = (data.discipline || "LIEN_QUAN").toUpperCase();
    var mainPlayers = Number(data.mainPlayers || 5);
    var subPlayers = Number(data.subPlayers || 2);
    var needRiot = (discipline === "VALORANT" || discipline === "TFT");

    var form = FormApp.create(title);
    form.setDescription("Form đăng ký chính thức được tạo tự động bởi PHENIKAA ESPORTS CLUB (PEC) (" + discipline + "). Tiền cọc: " + (data.depositPerTeam || 200000) + "đ.");

    var phoneRule = FormApp.createTextValidation().requireTextMatchesPattern("^0[0-9]{9}$").setHelpText("Nhập đúng 10 chữ số bắt đầu bằng 0").build();
    var riotRule = FormApp.createTextValidation().requireTextMatchesPattern("^[^#]+#[^#]+$").setHelpText("Riot ID phải đúng định dạng Name#TAG (vd: PEC#VN2)").build();

    if (discipline === "TFT") {
      form.addTextItem().setTitle("Ten_Doi").setHelpText("Họ và tên tuyển thủ").setRequired(true);
      form.addTextItem().setTitle("Tag_Ngan").setHelpText("Tên viết tắt (tối đa 6 ký tự)").setRequired(true);
      form.addTextItem().setTitle("Khoa_Lop").setHelpText("Khoa (tự nhập — không bắt buộc)").setRequired(false);
      form.addTextItem().setTitle("SDT_Zalo").setValidation(phoneRule).setRequired(true);
      form.addTextItem().setTitle("TV1_HoTen").setRequired(true);
      form.addTextItem().setTitle("TV1_UID").setHelpText("Riot ID (Name#TAG)").setValidation(riotRule).setRequired(true);
    } else {
      form.addTextItem().setTitle("Ten_Doi").setRequired(true);
      form.addTextItem().setTitle("Tag_Ngan").setHelpText("Mã viết tắt 3-6 ký tự (vd: CNTT 1)").setRequired(true);
      form.addTextItem().setTitle("Khoa_Lop").setHelpText("Khoa (tự nhập — không bắt buộc)").setRequired(false);
      form.addTextItem().setTitle("Doi_Truong").setRequired(true);
      form.addTextItem().setTitle("SDT_Zalo").setValidation(phoneRule).setRequired(true);
      for (var i = 1; i <= mainPlayers; i++) {
        form.addSectionHeaderItem().setTitle("Thành viên chính #" + i);
        form.addTextItem().setTitle("TV" + i + "_HoTen").setRequired(true);
        form.addTextItem().setTitle("TV" + i + "_IGN").setRequired(true);
        var uidItem = form.addTextItem().setTitle("TV" + i + "_UID").setRequired(true);
        if (needRiot) uidItem.setHelpText("Riot ID (Name#TAG)").setValidation(riotRule);
      }
      for (var j = 1; j <= subPlayers; j++) {
        form.addSectionHeaderItem().setTitle("Thành viên dự bị #" + j + " (Không bắt buộc)");
        form.addTextItem().setTitle("DB" + j + "_HoTen").setRequired(false);
        form.addTextItem().setTitle("DB" + j + "_IGN").setRequired(false);
        form.addTextItem().setTitle("DB" + j + "_UID").setRequired(false);
      }
    }
    form.addMultipleChoiceItem().setTitle("Da_Dong_Coc").setChoiceValues(["YES - Đã chuyển khoản cọc", "NO - Sẽ đóng khi check-in"]).setRequired(true);

    var ss = SpreadsheetApp.create("DS Đăng ký - " + (data.tournamentName || "Phenikaa Esports Club"));
    form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
    DriveApp.getFileById(ss.getId()).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    return ContentService.createTextOutput(JSON.stringify({
      ok: true,
      formUrl: form.getPublishedUrl(),
      editUrl: form.getEditUrl(),
      sheetCsvUrl: "https://docs.google.com/spreadsheets/d/" + ss.getId() + "/export?format=csv"
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, message: String(err) })).setMimeType(ContentService.MimeType.JSON);
  }
}`;

const SAMPLE_CSV = `Ten_Doi,Tag_Ngan,Khoa_Lop,Doi_Truong,SDT_Zalo,Danh_Sach_Thanh_Vien,Da_Dong_Coc
"Kỹ Thuật Y Sinh K18","KTYS 1","Khoa Y Sinh","Nguyễn Thành Công","0977112233","Nguyễn Thành Công|KTYS_Top|99011;Lê Minh Hoàng|KTYS_Jgl|99012;Trần Nhật Anh|KTYS_Mid|99013;Phạm Quốc Huy|KTYS_Ad|99014;Đỗ Gia Khánh|KTYS_Sp|99015;Vũ Bảo Long|KTYS_Sub1|99016","YES"
"Hóa Dược Allstars","HD 2","","Bùi Thị Mai Anh","0966554433","Bùi Thị Mai Anh|HD2_Sp|99021;Nguyễn Quang Dũng|HD2_Jgl|99022;Trần Hải Đăng|HD2_Mid|99023;Lê Văn Sơn|HD2_Top|99024;Phạm Anh Khoa|HD2_Ad|99025","YES"`;

export function SetupAndDrawView({ state, user }: Props) {
  const { openExternal } = useExternalLink();
  const [subTab, setSubTab] = useState<"IMPORT" | "WIZARD" | "DRAW">("IMPORT");
  const canEdit = canDo(user, "SETUP_DRAW");

  // Import state
  const [sheetUrl, setSheetUrl] = useState(state.googleForm.lastSheetCsvUrl || "");
  const [csvText, setCsvText] = useState("");
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [report, setReport] = useState<ImportValidationReport | null>(null);

  // Google Form Factory state
  const [webhookUrl, setWebhookUrl] = useState(state.googleForm.webhookUrl || "");
  const [showScript, setShowScript] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [creatingForm, setCreatingForm] = useState(false);
  const [factoryMsg, setFactoryMsg] = useState<string | null>(null);

  // Wizard state
  const [cfg, setCfg] = useState<TournamentConfig>(state.config);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  // Draw state
  const [antiSameFaculty, setAntiSameFaculty] = useState(state.liveDraw.antiSameFaculty);
  const [dragTeamId, setDragTeamId] = useState<string | null>(null);

  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);

  const downloadTemplate = async () => {
    try {
      const saved = await apiPost<{ ok: boolean; message: string }>("/api/export/save-local", {
        kind: "template",
      });
      if (saved.ok) setImportMsg(`✓ ${saved.message}`);
    } catch {
      // ignore local save fallback
    }
    const blob = new Blob(["\uFEFF" + SAMPLE_CSV], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Mau_Google_Form_PEC.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setSheetUrl("");
        setCsvText(reader.result);
        setImportMsg(`Đã đọc file "${file.name}" (${reader.result.split(/\r?\n/).filter(Boolean).length - 1} dòng dữ liệu). Bấm 'Import' để lưu vào SQLite!`);
      }
    };
    reader.readAsText(file, "utf-8");
    e.target.value = ""; // Allow re-uploading same filename cleanly
  };

  const runImport = async () => {
    setImporting(true);
    setImportMsg(null);
    setReport(null);
    try {
      const hasCsv = Boolean(csvText.trim());
      const res = await apiPost<{ ok: boolean; message?: string; report?: ImportValidationReport }>(
        "/api/import",
        {
          googleSheetUrl: hasCsv ? undefined : sheetUrl.trim() || undefined,
          csvText: hasCsv ? csvText.trim() : undefined,
          replaceExisting,
        }
      );
      if (res.ok && res.report) {
        setReport(res.report);
        setImportMsg(`Import thành công ${res.report.importedCount} đội vào SQLite!`);
      } else {
        setImportMsg(res.message || "Không thể import dữ liệu.");
      }
    } catch {
      setImportMsg("Lỗi kết nối máy chủ PEC Cloud. Vui lòng thử lại!");
    } finally {
      setImporting(false);
    }
  };

  const saveWizard = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiPost("/api/tournament/setup", cfg);
    setSavedMsg("Đã lưu kê khai giải đấu & cập nhật cấu trúc nhánh đấu!");
    setTimeout(() => setSavedMsg(null), 3000);
  };

  const runSmartDraw = async (liveEffect: boolean) => {
    await apiPost("/api/draw/smart", {
      antiSameFaculty,
      liveDrawEffect: liveEffect,
    });
  };

  const handleDropToGroup = async (group: string) => {
    if (!dragTeamId || !canEdit) return;
    await apiPost("/api/draw/assign", { teamId: dragTeamId, group });
    setDragTeamId(null);
  };

  const groups = Array.from({ length: Math.min(8, Math.max(1, state.config.groupCount)) }, (_, i) =>
    String.fromCharCode(65 + i)
  );
  const unassigned = state.teams.filter((t) => !groups.includes(t.group));

  const theme = getGameTheme(state.config.discipline);

  return (
    <div className="space-y-5">
      {/* Header & Sub-tabs */}
      <section className="hud-card-active rounded-3xl p-5 sm:p-6 overflow-hidden flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <TacticalOptic accent={theme.opticAccent} />
        <div className="relative space-y-1">
          <div className={`text-[11px] font-mono uppercase tracking-[0.2em] font-bold ${theme.accentText}`}>
            {theme.fullName} · TOURNAMENT WIZARD
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            Thiết lập Giải đấu · Google Form · Bốc thăm Bảng đấu
          </h1>
          <p className="text-xs text-veloce-silver">
            Quy trình chuẩn: (1) Import Google Form/Sheet → (2) Kê khai thông tin giải → (3) Kéo-thả hoặc Bốc thăm tự động chống cùng Khoa.
          </p>
        </div>

        <div className="relative inline-flex flex-wrap rounded-xl bg-black/40 p-1 border border-white/10">
          <button
            type="button"
            onClick={() => setSubTab("IMPORT")}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              subTab === "IMPORT"
                ? "bg-[var(--accent-primary)] text-white shadow"
                : "text-veloce-silver hover:text-white"
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" /> 1. Google Form / CSV
          </button>
          <button
            type="button"
            onClick={() => setSubTab("WIZARD")}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              subTab === "WIZARD"
                ? "bg-[var(--accent-primary)] text-white shadow"
                : "text-veloce-silver hover:text-white"
            }`}
          >
            <Sliders className="w-4 h-4" /> 2. Kê khai Giải đấu
          </button>
          <button
            type="button"
            onClick={() => setSubTab("DRAW")}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              subTab === "DRAW"
                ? "bg-[var(--accent-primary)] text-white shadow"
                : "text-veloce-silver hover:text-white"
            }`}
          >
            <Shuffle className="w-4 h-4" /> 3. Sắp xếp & Bốc thăm
          </button>
        </div>
      </section>

      {/* TAB 1: GOOGLE FORM FACTORY + CSV/SHEET IMPORT */}
      {subTab === "IMPORT" && (
        <div className="space-y-5">
          {/* GOOGLE FORM FACTORY (1-CLICK AUTO-CREATE) */}
          <div className="hud-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-[var(--accent-secondary)] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> GOOGLE FORM FACTORY · TỰ ĐỘNG TẠO FORM 1-CLICK (0Đ)
                </div>
                <h2 className="font-display text-lg font-bold text-white mt-0.5">
                  Tự động tạo Google Form chuẩn cột & lấy Link ngay trên phần mềm
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setShowScript((s) => !s)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400/12 hover:bg-amber-400/22 border border-amber-400/35 text-xs font-semibold text-amber-200 transition"
              >
                <Code2 className="w-4 h-4" />
                {showScript ? "Ẩn hướng dẫn cài 1 lần" : "Cài đặt cầu nối 1 lần (60 giây)"}
              </button>
            </div>

            {showScript && (
              <div className="p-4 rounded-2xl bg-black/45 border border-amber-400/30 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-amber-200 font-semibold">
                    Chỉ làm 1 lần duy nhất: Mở <code>script.google.com</code> → New Project → Dán mã này → Deploy → Web App (Who has access: <strong>Anyone</strong>) → Copy Link dán vào ô bên dưới!
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(APPS_SCRIPT_CODE).catch(() => {});
                      setCopiedScript(true);
                      setTimeout(() => setCopiedScript(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold transition"
                  >
                    {copiedScript ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedScript ? "Đã sao chép mã!" : "Copy mã Google Apps Script"}
                  </button>
                </div>
                <pre className="p-3 rounded-xl bg-black/60 border border-white/10 text-[10px] font-mono text-veloce-silver overflow-x-auto max-h-44">
                  {APPS_SCRIPT_CODE}
                </pre>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                disabled={!canEdit}
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="Dán Link Google Apps Script Web App (https://script.google.com/macros/s/.../exec)"
                className="tactical-input flex-1 min-w-[260px] rounded-xl px-3.5 py-2.5 text-xs font-mono"
              />
              <button
                disabled={!canEdit}
                onClick={async () => {
                  const res = await apiPost<{ ok: boolean; message: string }>(
                    "/api/google-form/config",
                    { webhookUrl }
                  );
                  setFactoryMsg(res.message);
                }}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white"
              >
                Lưu cầu nối
              </button>
              <button
                disabled={!canEdit || creatingForm}
                onClick={async () => {
                  setCreatingForm(true);
                  setFactoryMsg(null);
                  try {
                    if (webhookUrl !== state.googleForm.webhookUrl && webhookUrl.trim()) {
                      await apiPost("/api/google-form/config", { webhookUrl });
                    }
                    const res = await apiPost<{
                      ok: boolean;
                      message: string;
                      sheetCsvUrl?: string;
                    }>("/api/google-form/create");
                    setFactoryMsg(res.message);
                    if (res.ok && res.sheetCsvUrl) {
                      setSheetUrl(res.sheetCsvUrl);
                    }
                  } finally {
                    setCreatingForm(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold shadow-glow disabled:opacity-40"
              >
                <Sparkles className="w-4 h-4" />
                {creatingForm
                  ? "Đang tạo Google Form..."
                  : `Tạo Google Form tự động (${state.config.discipline})`}
              </button>
            </div>

            {factoryMsg && (
              <div className="p-2.5 rounded-xl bg-veloce-blue/20 border border-veloce-cyan/40 text-xs text-veloce-frost font-semibold">
                {factoryMsg}
              </div>
            )}

            {state.googleForm.lastFormUrl && (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 flex flex-col md:flex-row items-center gap-4">
                <div className="bg-white p-2.5 rounded-xl shrink-0">
                  <QRCodeSVG value={state.googleForm.lastFormUrl} size={96} />
                </div>
                <div className="flex-1 min-w-0 space-y-1.5 text-xs font-mono">
                  <div className="text-emerald-300 font-bold">
                    ✓ Google Form gần nhất (tạo lúc {state.googleForm.lastCreatedAt}):
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-veloce-muted shrink-0">Link Đăng ký:</span>
                    <button
                      onClick={() => openExternal(state.googleForm.lastFormUrl!, "Google Form Đăng ký Giải")}
                      className="text-veloce-cyan underline truncate text-left"
                    >
                      {state.googleForm.lastFormUrl}
                    </button>
                    <ExternalLink className="w-3.5 h-3.5 text-veloce-cyan shrink-0" />
                  </div>
                  {state.googleForm.lastEditUrl && (
                    <div className="flex items-center gap-2">
                      <span className="text-veloce-muted shrink-0">Link Sửa Form:</span>
                      <button
                        onClick={() => openExternal(state.googleForm.lastEditUrl!, "Chỉnh sửa Google Form")}
                        className="text-amber-300 underline truncate text-left"
                      >
                        {state.googleForm.lastEditUrl}
                      </button>
                    </div>
                  )}
                  {state.googleForm.lastSheetCsvUrl && (
                    <div className="flex items-center gap-2">
                      <span className="text-veloce-muted shrink-0">Sheet CSV tự động:</span>
                      <button
                        onClick={() => setSheetUrl(state.googleForm.lastSheetCsvUrl || "")}
                        className="text-emerald-300 underline truncate text-left"
                      >
                        Bấm nạp link Sheet vào ô Import bên dưới
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
          <div className="xl:col-span-3 hud-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">
                Nạp danh sách đội từ Google Sheet / File CSV
              </h2>
              <button
                onClick={downloadTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-veloce-cyan font-semibold"
              >
                <Download className="w-3.5 h-3.5" /> Tải mẫu Google Form CSV
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-mono text-veloce-muted uppercase">
                Cách 1: Dán trực tiếp Link Google Sheet (bật chia sẻ Xem)
              </label>
              <input
                type="url"
                disabled={!canEdit}
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="w-full bg-veloce-abyss border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono text-veloce-muted uppercase">
                  Cách 2: Chọn file .CSV tải từ Google Form hoặc dán nội dung CSV
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-veloce-blue/25 hover:bg-veloce-blue text-veloce-cyan hover:text-white text-xs font-semibold cursor-pointer transition">
                  <Upload className="w-3.5 h-3.5" /> {uploadedFileName ? `File: ${uploadedFileName}` : "Chọn file .CSV"}
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                </label>
              </div>
              <textarea
                rows={6}
                disabled={!canEdit}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder="Dán nội dung CSV theo mẫu chuẩn hoặc bấm 'Nạp dữ liệu mẫu' bên dưới để test ngay..."
                className="w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-xs font-mono text-veloce-frost"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-veloce-silver cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                />
                Ghi đè toàn bộ danh sách đội hiện tại
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSheetUrl("");
                    setCsvText(SAMPLE_CSV);
                  }}
                  className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-veloce-silver"
                >
                  Điền CSV mẫu test
                </button>
                <button
                  disabled={!canEdit || importing}
                  onClick={runImport}
                  className="px-5 py-2 rounded-xl bg-veloce-blue hover:bg-veloce-cyan text-white text-sm font-bold shadow-glow disabled:opacity-40"
                >
                  {importing ? "Rust đang kiểm tra..." : "Import & Quét trùng UID / Riot ID"}
                </button>
              </div>
            </div>

            {importMsg && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200 font-semibold">
                {importMsg}
              </div>
            )}
          </div>

          {/* Anti-Fraud Report + Standard Form Guide */}
          <div className="xl:col-span-2 space-y-4">
            <div className="hud-card rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-amber-300">
                Bộ khung cột Google Form thống nhất
              </h3>
              <ul className="text-xs text-veloce-silver space-y-1.5 font-mono">
                <li>1. <span className="text-white">Ten_Doi</span> · Tên chính thức</li>
                <li>2. <span className="text-white">Tag_Ngan</span> · Mã viết tắt (vd: CNTT 1)</li>
                <li>3. <span className="text-white">Khoa_Lop</span> · Tự nhập (không bắt buộc — có thể bỏ trống)</li>
                <li>4. <span className="text-white">Doi_Truong</span> & <span className="text-white">SDT_Zalo</span></li>
                <li>5. <span className="text-white">TV1_HoTen, TV1_IGN, TV1_UID</span> (tách từng ô, không thu MSSV) hoặc gộp <code className="text-amber-300">HoTen|IGN|UID</code></li>
                <li>6. <span className="text-white">Da_Dong_Coc</span> · YES / NO</li>
              </ul>
            </div>

            {report && (
              <div className="hud-card rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  Báo cáo Kiểm tra Chống gian lận (Rust)
                </h3>
                <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs">
                  <div className="p-2 rounded-lg bg-emerald-500/15 text-emerald-300">
                    <div className="text-lg font-bold">{report.importedCount}</div>
                    Đã nhập
                  </div>
                  <div className="p-2 rounded-lg bg-rose-500/15 text-rose-300">
                    <div className="text-lg font-bold">{report.duplicateUids.length}</div>
                    Trùng UID
                  </div>
                  <div className="p-2 rounded-lg bg-amber-500/15 text-amber-300">
                    <div className="text-lg font-bold">{(report.invalidRiotIds || []).length}</div>
                    Riot ID lỗi
                  </div>
                </div>

                {[
                  ...report.duplicateStudentIds,
                  ...report.duplicateUids,
                  ...(report.invalidRiotIds || []),
                  ...report.warnings,
                ].map(
                  (w, i) => (
                    <div
                      key={i}
                      className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        </div>
        </div>
      )}

      {/* TAB 2: TOURNAMENT SETUP WIZARD */}
      {subTab === "WIZARD" && (
        <form onSubmit={saveWizard} className="hud-card rounded-2xl p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="text-xs font-mono text-veloce-muted uppercase">Tên giải đấu</label>
              <input
                disabled={!canEdit}
                value={cfg.name}
                onChange={(e) => setCfg({ ...cfg, name: e.target.value })}
                className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs font-mono text-veloce-muted uppercase">Bộ môn Esports</label>
              <select
                disabled={!canEdit}
                value={cfg.discipline}
                onChange={(e) => setCfg({ ...cfg, discipline: e.target.value })}
                className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
              >
                <option value="LIEN_QUAN">Liên Quân Mobile</option>
                <option value="LOL">Liên Minh Huyền Thoại</option>
                <option value="VALORANT">VALORANT</option>
                <option value="PUBG_MOBILE">PUBG Mobile</option>
                <option value="TFT">Đấu Trường Chân Lý (TFT)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-mono text-veloce-muted uppercase">Thể thức thi đấu</label>
              <select
                disabled={!canEdit}
                value={cfg.format}
                onChange={(e) => setCfg({ ...cfg, format: e.target.value })}
                className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
              >
                <option value="DE">Double Elimination (Nhánh Thắng / Thua)</option>
                <option value="SE">Single Elimination (Loại trực tiếp)</option>
                <option value="RR">Vòng bảng tính điểm (Round Robin)</option>
                <option value="SWISS">Hệ Thụy Sĩ (Swiss System)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-mono text-veloce-muted uppercase">Tổng số đội dự kiến</label>
              <input
                type="number"
                disabled={!canEdit}
                value={cfg.maxTeams}
                onChange={(e) => setCfg({ ...cfg, maxTeams: Number(e.target.value) })}
                className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="text-xs font-mono text-veloce-muted uppercase">
                Số tuyển thủ Chính + Dự bị
              </label>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <input
                  type="number"
                  disabled={!canEdit}
                  value={cfg.mainPlayers}
                  onChange={(e) => setCfg({ ...cfg, mainPlayers: Number(e.target.value) })}
                  className="bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white font-mono"
                  placeholder="Chính (5)"
                />
                <input
                  type="number"
                  disabled={!canEdit}
                  value={cfg.subPlayers}
                  onChange={(e) => setCfg({ ...cfg, subPlayers: Number(e.target.value) })}
                  className="bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white font-mono"
                  placeholder="Dự bị (2)"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-mono text-veloce-muted uppercase">
                Số bảng đấu & Số đội / bảng
              </label>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  max={8}
                  disabled={!canEdit}
                  value={cfg.groupCount}
                  onChange={(e) => setCfg({ ...cfg, groupCount: Number(e.target.value) })}
                  className="bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white font-mono"
                />
                <input
                  type="number"
                  disabled={!canEdit}
                  value={cfg.teamsPerGroup}
                  onChange={(e) => setCfg({ ...cfg, teamsPerGroup: Number(e.target.value) })}
                  className="bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white font-mono"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-mono text-veloce-muted uppercase">Thể thức ván mặc định</label>
              <select
                disabled={!canEdit}
                value={cfg.defaultBo}
                onChange={(e) => setCfg({ ...cfg, defaultBo: Number(e.target.value) })}
                className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white font-mono"
              >
                <option value={1}>BO1</option>
                <option value={3}>BO3</option>
                <option value={5}>BO5</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-mono text-veloce-muted uppercase">Tiền cọc / Đội (VNĐ)</label>
              <input
                type="number"
                step={50000}
                disabled={!canEdit}
                value={cfg.depositPerTeam}
                onChange={(e) => setCfg({ ...cfg, depositPerTeam: Number(e.target.value) })}
                className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="text-xs font-mono text-veloce-muted uppercase">Địa điểm / Hội trường</label>
              <input
                disabled={!canEdit}
                value={cfg.venueName}
                onChange={(e) => setCfg({ ...cfg, venueName: e.target.value })}
                className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            {savedMsg ? (
              <span className="text-xs font-semibold text-emerald-300">{savedMsg}</span>
            ) : (
              <span className="text-xs text-veloce-muted">
                Lưu kê khai sẽ tự động cập nhật lại cấu trúc bảng đấu và nhánh cây SVG.
              </span>
            )}
            <button
              type="submit"
              disabled={!canEdit}
              className="px-6 py-2.5 rounded-xl bg-veloce-blue hover:bg-veloce-cyan text-white font-bold text-sm shadow-glow disabled:opacity-40"
            >
              Lưu kê khai Giải đấu
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: MANUAL DRAG-DROP & SMART RANDOM DRAW */}
      {subTab === "DRAW" && (
        <div className="space-y-4">
          <div className="hud-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-veloce-frost cursor-pointer">
              <input
                type="checkbox"
                checked={antiSameFaculty}
                onChange={(e) => setAntiSameFaculty(e.target.checked)}
                className="w-4 h-4 accent-veloce-cyan"
              />
              <span>
                <strong>Chống đụng cùng Khoa/Lớp</strong> ở Vòng 1 khi bốc thăm tự động
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                disabled={!canEdit}
                onClick={() => runSmartDraw(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-veloce-blue hover:bg-veloce-cyan text-white text-sm font-bold shadow-glow disabled:opacity-40"
              >
                <Shuffle className="w-4 h-4" /> Random chia {groups.length} bảng ngay
              </button>
              <button
                onClick={async () => {
                  if (canEdit) await runSmartDraw(true);
                  openExternal(`${getApiBase()}/live-draw`, "Màn hình Quay số Live Draw (LED/OBS)");
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-bold"
              >
                <Tv className="w-4 h-4" /> Mở màn hình Quay số Live Draw (LED/OBS)
              </button>
            </div>
          </div>

          {unassigned.length > 0 && (
            <div className="hud-card rounded-2xl p-4 space-y-2 border-amber-400/40">
              <div className="text-xs font-mono text-amber-300 uppercase">
                Đội mới Import chưa xếp bảng ({unassigned.length}) — Kéo thả vào các Bảng bên dưới:
              </div>
              <div className="flex flex-wrap gap-2">
                {unassigned.map((t) => (
                  <div
                    key={t.id}
                    draggable={canEdit}
                    onDragStart={() => setDragTeamId(t.id)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-xs font-semibold text-white cursor-grab flex items-center gap-1.5"
                  >
                    <GripVertical className="w-3.5 h-3.5 text-amber-300" />
                    [{t.shortTag}] {t.name}
                    {t.faculty?.trim() && (
                      <>
                        {" "}· <span className="text-amber-200">{t.faculty}</span>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Drag & Drop Group Columns */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {groups.map((g) => {
              const gTeams = state.teams.filter((t) => t.group === g);
              return (
                <div
                  key={g}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropToGroup(g)}
                  className="hud-card rounded-2xl p-4 space-y-2.5 min-h-[320px] border-t-4 border-t-veloce-cyan"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-lg font-bold text-veloce-cyan">
                      BẢNG {g}
                    </h3>
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-veloce-abyss text-veloce-silver">
                      {gTeams.length} đội
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {gTeams.map((t, idx) => (
                      <div
                        key={t.id}
                        draggable={canEdit}
                        onDragStart={() => setDragTeamId(t.id)}
                        className="p-2.5 rounded-xl bg-veloce-abyss/80 border border-white/10 hover:border-veloce-cyan/60 cursor-grab transition flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            <span className="font-mono text-veloce-cyan mr-1.5">#{idx + 1}</span>
                            [{t.shortTag}] {t.name}
                          </div>
                          <div className="text-[10px] text-veloce-muted truncate">{t.faculty}</div>
                        </div>
                        <GripVertical className="w-3.5 h-3.5 text-veloce-muted shrink-0" />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
