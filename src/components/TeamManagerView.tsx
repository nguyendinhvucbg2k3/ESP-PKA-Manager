import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Crown,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Account, AppState, Player, Team, TftPlayer, canDo } from "../types";
import { apiDelete, apiPost, apiPut } from "../api";
import { getGameTheme } from "../theme";
import { LiveStatusPill, TacticalOptic } from "./fragma/TacticalGlass";

interface Props {
  state: AppState;
  user: Account;
}

interface RosterDraft {
  id?: string;
  name: string;
  studentId: string;
  ign: string;
  uid: string;
  role: "MAIN" | "SUB";
  checkedIn: boolean;
}

function makeDefaultRoster(count: number, tag: string, isVal: boolean): RosterDraft[] {
  return Array.from({ length: Math.max(1, count) }, (_, i) => ({
    name: `Thành viên ${i + 1}`,
    studentId: "",
    ign: `${tag || "PEC"}_P${i + 1}`,
    uid: isVal ? `${tag || "PEC"}_P${i + 1}#VN1` : "",
    role: i < 5 ? "MAIN" : "SUB",
    checkedIn: false,
  }));
}

export function TeamManagerView({ state, user }: Props) {
  const canEdit = canDo(user, "SETUP_DRAW");
  const discipline = state.config.discipline.toUpperCase();
  const isTft = discipline === "TFT";
  const isVal = discipline === "VALORANT";
  const theme = getGameTheme(discipline);

  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("ALL");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Team modal state (AoV / VALORANT)
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [creatingTeam, setCreatingTeam] = useState(false);
  const [tName, setTName] = useState("");
  const [tTag, setTTag] = useState("");
  const [tFaculty, setTFaculty] = useState("");
  const [tGroup, setTGroup] = useState("A");
  const [tSeed, setTSeed] = useState(1);
  const [tCaptain, setTCaptain] = useState("");
  const [tPhone, setTPhone] = useState("");
  const [tDeposit, setTDeposit] = useState("UNPAID");
  const [tRoster, setTRoster] = useState<RosterDraft[]>([]);

  // TFT player modal state
  const [editingTft, setEditingTft] = useState<TftPlayer | null>(null);
  const [creatingTft, setCreatingTft] = useState(false);
  const [pName, setPName] = useState("");
  const [pRiot, setPRiot] = useState("");
  const [pSid, setPSid] = useState("");
  const [pFaculty, setPFaculty] = useState("Phenikaa TFT");

  const validGroups = useMemo(
    () =>
      Array.from({ length: Math.max(1, Math.min(8, state.config.groupCount || 1)) }, (_, i) =>
        String.fromCharCode(65 + i)
      ),
    [state.config.groupCount]
  );

  const actualCount = isTft ? state.tft.players.length : state.teams.length;
  const targetCount = state.config.maxTeams || actualCount;
  const hasMismatch = actualCount !== targetCount;

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.teams
      .filter((t) => {
        if (groupFilter !== "ALL" && t.group !== groupFilter) return false;
        if (!q) return true;
        return (
          t.name.toLowerCase().includes(q) ||
          t.shortTag.toLowerCase().includes(q) ||
          t.faculty.toLowerCase().includes(q) ||
          t.captainName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.group.localeCompare(b.group) || a.seed - b.seed);
  }, [state.teams, search, groupFilter]);

  const filteredTft = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.tft.players.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.riotId.toLowerCase().includes(q) ||
        p.faculty.toLowerCase().includes(q)
      );
    });
  }, [state.tft.players, search]);

  const openCreateTeam = () => {
    setEditingTeam(null);
    setCreatingTeam(true);
    setTName("");
    setTTag("");
    setTFaculty("CNTT");
    setTGroup(validGroups[state.teams.length % validGroups.length] || "A");
    setTSeed(state.teams.length + 1);
    setTCaptain("");
    setTPhone("");
    setTDeposit("UNPAID");
    setTRoster(makeDefaultRoster(state.config.mainPlayers || 5, "NEW", isVal));
  };

  const openEditTeam = (team: Team) => {
    setCreatingTeam(false);
    setEditingTeam(team);
    setTName(team.name);
    setTTag(team.shortTag);
    setTFaculty(team.faculty);
    setTGroup(team.group);
    setTSeed(team.seed);
    setTCaptain(team.captainName);
    setTPhone(team.captainPhone);
    setTDeposit(team.depositStatus);
    setTRoster(
      (team.roster || []).map((p: Player) => ({
        id: p.id,
        name: p.name,
        studentId: p.studentId,
        ign: p.ign,
        uid: p.uid,
        role: p.role === "SUB" ? "SUB" : "MAIN",
        checkedIn: p.checkedIn,
      }))
    );
  };

  const saveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !tName.trim() || !tTag.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const payload = {
        name: tName.trim(),
        shortTag: tTag.trim().toUpperCase(),
        faculty: tFaculty.trim(),
        group: tGroup,
        seed: Number(tSeed) || 1,
        captainName: tCaptain.trim(),
        captainPhone: tPhone.trim(),
        depositStatus: tDeposit,
        roster: tRoster,
        rebuildBracket: true,
        syncMaxTeams: true,
      };
      if (editingTeam) {
        const res = await apiPut<{ ok: boolean; message?: string }>(`/api/teams/${editingTeam.id}`, payload);
        if (!res.ok) throw new Error(res.message || "Lỗi cập nhật đội tuyển");
        setNotice(`✓ Đã cập nhật đội [${payload.shortTag}] ${payload.name} và đồng bộ nhánh đấu.`);
      } else {
        const res = await apiPost<{ ok: boolean; message?: string }>("/api/teams", payload);
        if (!res.ok) throw new Error(res.message || "Lỗi thêm đội tuyển");
        setNotice(`✓ Đã thêm đội mới [${payload.shortTag}] ${payload.name} và cập nhật nhánh đấu.`);
      }
      setEditingTeam(null);
      setCreatingTeam(false);
    } catch (err) {
      setNotice(`⚠ ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const deleteTeam = async (team: Team) => {
    if (!canEdit) return;
    if (!window.confirm(`Xóa đội [${team.shortTag}] ${team.name}? Ghế ngồi sẽ được giải phóng và nhánh đấu sẽ tự cập nhật.`)) {
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await apiDelete(`/api/teams/${team.id}`);
      setNotice(`✓ Đã xóa đội [${team.shortTag}] ${team.name} và đồng bộ nhánh đấu.`);
    } finally {
      setBusy(false);
    }
  };

  const openCreateTft = () => {
    setEditingTft(null);
    setCreatingTft(true);
    setPName("");
    setPRiot("");
    setPSid("");
    setPFaculty("Phenikaa TFT");
  };

  const openEditTft = (p: TftPlayer) => {
    setCreatingTft(false);
    setEditingTft(p);
    setPName(p.name);
    setPRiot(p.riotId);
    setPSid(p.studentId);
    setPFaculty(p.faculty);
  };

  const saveTftPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !pName.trim() || !pRiot.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const payload = {
        name: pName.trim(),
        riotId: pRiot.trim(),
        studentId: pSid.trim(),
        faculty: pFaculty.trim(),
      };
      if (editingTft) {
        await apiPut(`/api/tft/players/${editingTft.id}`, payload);
        setNotice(`✓ Đã cập nhật kỳ thủ ${payload.name} (${payload.riotId}).`);
      } else {
        await apiPost("/api/tft/players", payload);
        setNotice(`✓ Đã thêm kỳ thủ ${payload.name} (${payload.riotId}) và chia lại Lobby 8 người.`);
      }
      setEditingTft(null);
      setCreatingTft(false);
    } finally {
      setBusy(false);
    }
  };

  const deleteTftPlayer = async (p: TftPlayer) => {
    if (!canEdit) return;
    if (!window.confirm(`Xóa kỳ thủ ${p.name} (${p.riotId}) khỏi giải TFT?`)) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiDelete(`/api/tft/players/${p.id}`);
      setNotice(`✓ Đã xóa kỳ thủ ${p.name} và tự động chia lại Lobby.`);
    } finally {
      setBusy(false);
    }
  };

  const runSyncCount = async (mode: "SYNC_EXACT" | "ADOPT_ACTUAL", customTarget?: number) => {
    if (!canEdit) return;
    setBusy(true);
    setNotice(null);
    try {
      if (isTft) {
        await apiPost("/api/tft/players/sync-count", {
          mode,
          targetCount: customTarget ?? targetCount,
        });
        setNotice(
          mode === "ADOPT_ACTUAL"
            ? `✓ Đã cập nhật Thiết lập giải TFT thành đúng ${actualCount} kỳ thủ.`
            : `✓ Đã đồng bộ danh sách TFT về đúng ${customTarget ?? targetCount} kỳ thủ & chia lại Lobby 8 người.`
        );
      } else {
        await apiPost("/api/teams/sync-count", {
          mode,
          targetCount: customTarget ?? targetCount,
        });
        setNotice(
          mode === "ADOPT_ACTUAL"
            ? `✓ Đã cập nhật Thiết lập giải thành đúng ${actualCount} đội & dựng lại nhánh.`
            : `✓ Đã đồng bộ danh sách về đúng ${customTarget ?? targetCount} đội & dựng lại nhánh đấu.`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* HERO HEADER */}
      <section className="hud-card-active rounded-3xl p-5 sm:p-6 overflow-hidden flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <TacticalOptic accent={theme.opticAccent} />
        <div className="relative space-y-1">
          <div className={`text-[11px] font-mono uppercase tracking-[0.2em] font-bold flex items-center gap-1.5 ${theme.accentText}`}>
            {isTft ? <Crown className="w-3.5 h-3.5" /> : <Users className="w-3.5 h-3.5" />}
            {isTft ? "QUẢN LÝ KỲ THỦ TFT (LOBBY 8 NGƯỜI)" : `QUẢN LÝ ĐỘI TUYỂN · ${theme.shortName}`}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            {isTft ? "Danh sách Kỳ thủ Đấu Trường Chân Lý" : "Quản lý Đội tuyển & Đội hình thi đấu"}
          </h1>
          <p className="text-xs text-veloce-silver max-w-2xl">
            Thêm mới, chỉnh sửa thông tin/thành viên, xóa hoặc đồng bộ nhanh số lượng {isTft ? "kỳ thủ" : "đội tuyển"} khớp 100% với mục Thiết lập Giải đấu và Vận hành.
          </p>
        </div>

        <div className="relative flex flex-wrap items-center gap-2">
          <LiveStatusPill
            tone={hasMismatch ? "amber" : "emerald"}
            label="Thực tế / Thiết lập:"
            value={`${actualCount} / ${targetCount} ${isTft ? "kỳ thủ" : "đội"}`}
          />
          {canEdit && (
            <button
              type="button"
              onClick={isTft ? openCreateTft : openCreateTeam}
              className="tactical-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold"
            >
              <Plus className="w-4 h-4" />
              {isTft ? "Thêm Kỳ thủ mới" : "Thêm Đội tuyển mới"}
            </button>
          )}
        </div>
      </section>

      {/* CONFLICT RESOLUTION BANNER */}
      {hasMismatch && (
        <div className="p-4 rounded-2xl bg-amber-500/12 border border-amber-400/45 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-100">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-amber-200">
                Phát hiện xung đột số lượng: Thiết lập Giải là {targetCount} {isTft ? "kỳ thủ" : "đội"}, nhưng danh sách hiện có {actualCount}!
              </div>
              <div className="text-[11px] text-amber-200/80 mt-0.5">
                Chọn 1 trong 2 phương án bên phải để khớp tuyệt đối giữa mục Thiết lập Giải đấu và mục Vận hành.
              </div>
            </div>
          </div>
          {canEdit && (
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => runSyncCount("SYNC_EXACT")}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs hover:brightness-110 disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {actualCount > targetCount
                  ? `Cắt về đúng ${targetCount}`
                  : `Thêm Slot TBD đủ ${targetCount}`}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => runSyncCount("ADOPT_ACTUAL")}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white font-bold text-xs disabled:opacity-50"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                Đổi Thiết lập thành {actualCount}
              </button>
            </div>
          )}
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-xs text-emerald-200 font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="text-veloce-muted hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TOOLBAR: SEARCH + GROUP FILTER + QUICK COUNT SYNC */}
      <div className="hud-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-veloce-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isTft ? "Tìm theo tên kỳ thủ, Riot ID, khoa..." : "Tìm theo tên đội, Tag, khoa, đội trưởng..."}
              className="tactical-input w-full pl-9 pr-3 py-2 rounded-xl text-xs"
            />
          </div>

          {!isTft && (
            <div className="flex items-center gap-1 flex-wrap">
              {["ALL", ...validGroups].map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGroupFilter(g)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-bold border transition-colors ${
                    groupFilter === g
                      ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-white"
                      : "bg-black/30 border-white/10 text-veloce-muted hover:text-white"
                  }`}
                >
                  {g === "ALL" ? `Tất cả (${state.teams.length})` : `Bảng ${g}`}
                </button>
              ))}
            </div>
          )}
        </div>

        {canEdit && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-mono text-veloce-muted uppercase">Chỉnh nhanh quy mô:</span>
            {(isTft ? [8, 16, 24, 32] : [8, 12, 16, 32]).map((n) => (
              <button
                key={n}
                type="button"
                disabled={busy}
                onClick={() => runSyncCount("SYNC_EXACT", n)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition-colors ${
                  actualCount === n && targetCount === n
                    ? "bg-emerald-500/20 border-emerald-400/45 text-emerald-200"
                    : "bg-white/5 hover:bg-white/12 border-white/10 text-veloce-silver"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* DATA TABLE: TFT PLAYERS vs AOV/VALORANT TEAMS */}
      {isTft ? (
        <div className="hud-card rounded-3xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-black/40 border-b border-white/10 text-[10px] font-mono uppercase text-veloce-muted">
                <tr>
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Kỳ thủ</th>
                  <th className="px-4 py-3">Riot ID</th>
                  <th className="px-4 py-3">Khoa / MSSV</th>
                  <th className="px-4 py-3 text-right">Điểm</th>
                  <th className="px-4 py-3 text-right">Top 1 / Top 4</th>
                  {canEdit && <th className="px-4 py-3 text-right">Thao tác</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredTft.map((p, idx) => (
                  <tr key={p.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="px-4 py-3 font-mono text-veloce-muted">{idx + 1}</td>
                    <td className="px-4 py-3 font-bold text-white">
                      {p.name}
                      {p.isChampion && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-mono font-bold">
                          VÔ ĐỊCH
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-amber-200">{p.riotId}</td>
                    <td className="px-4 py-3 text-veloce-silver">
                      {p.faculty} {p.studentId ? `· ${p.studentId}` : ""}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-white">{p.totalPoints}</td>
                    <td className="px-4 py-3 text-right font-mono text-veloce-silver">
                      {p.top1Count} / {p.top4Count}
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditTft(p)}
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-sky-500/20 border border-white/10 text-sky-300"
                            title="Chỉnh sửa kỳ thủ"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteTftPlayer(p)}
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 border border-white/10 text-rose-300"
                            title="Xóa kỳ thủ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="hud-card rounded-3xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-black/40 border-b border-white/10 text-[10px] font-mono uppercase text-veloce-muted">
                <tr>
                  <th className="px-4 py-3">Bảng / Seed</th>
                  <th className="px-4 py-3">Đội tuyển</th>
                  <th className="px-4 py-3">Khoa / Lớp</th>
                  <th className="px-4 py-3">Đội trưởng</th>
                  <th className="px-4 py-3 text-center">Thành viên</th>
                  <th className="px-4 py-3 text-center">Cọc / Check-in</th>
                  {canEdit && <th className="px-4 py-3 text-right">Thao tác</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredTeams.map((t) => (
                  <tr key={t.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="px-4 py-3 font-mono">
                      <span className="px-2 py-0.5 rounded bg-white/10 text-white font-bold">
                        Bảng {t.group}
                      </span>
                      <span className="ml-1.5 text-veloce-muted">#{t.seed}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-white">
                        <span className="font-mono text-[var(--accent-secondary)] mr-1.5">[{t.shortTag}]</span>
                        {t.name}
                      </div>
                      <div className="text-[10px] font-mono text-veloce-muted">{t.code}</div>
                    </td>
                    <td className="px-4 py-3 text-veloce-silver">{t.faculty}</td>
                    <td className="px-4 py-3">
                      <div className="text-white">{t.captainName}</div>
                      <div className="text-[10px] font-mono text-veloce-muted">{t.captainPhone || "—"}</div>
                    </td>
                    <td className="px-4 py-3 text-center font-mono text-white">
                      {t.roster?.length || 0} người
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                            t.depositStatus === "PAID"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-amber-500/20 text-amber-300"
                          }`}
                        >
                          {t.depositStatus === "PAID" ? "ĐÃ CỌC" : "CHƯA CỌC"}
                        </span>
                        {t.checkedIn && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 text-[10px] font-mono font-bold">
                            CHECK-IN
                          </span>
                        )}
                      </div>
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditTeam(t)}
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-sky-500/20 border border-white/10 text-sky-300"
                            title="Chỉnh sửa đội & thành viên"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteTeam(t)}
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 border border-white/10 text-rose-300"
                            title="Xóa đội tuyển"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT TEAM (AOV / VALORANT) */}
      {(creatingTeam || editingTeam) && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={saveTeam}
            className="hud-card-active rounded-3xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xl font-bold text-white">
                {editingTeam ? `Chỉnh sửa đội [${editingTeam.shortTag}]` : "Thêm Đội tuyển mới"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setCreatingTeam(false);
                  setEditingTeam(null);
                }}
                className="p-1.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-veloce-silver"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-mono text-veloce-muted mb-1">Tên đội tuyển *</label>
                <input
                  required
                  value={tName}
                  onChange={(e) => setTName(e.target.value)}
                  placeholder="VD: Phenikaa Dragons"
                  className="tactical-input w-full px-3 py-2 rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono text-veloce-muted mb-1">Tag ngắn (2–6 ký tự) *</label>
                <input
                  required
                  maxLength={8}
                  value={tTag}
                  onChange={(e) => setTTag(e.target.value.toUpperCase())}
                  placeholder="VD: PKD"
                  className="tactical-input w-full px-3 py-2 rounded-xl text-xs font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono text-veloce-muted mb-1">Khoa / Lớp / Đơn vị</label>
                <input
                  value={tFaculty}
                  onChange={(e) => setTFaculty(e.target.value)}
                  className="tactical-input w-full px-3 py-2 rounded-xl text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-mono text-veloce-muted mb-1">Bảng đấu</label>
                  <select
                    value={tGroup}
                    onChange={(e) => setTGroup(e.target.value)}
                    className="tactical-input w-full px-3 py-2 rounded-xl text-xs font-mono"
                  >
                    {validGroups.map((g) => (
                      <option key={g} value={g}>
                        Bảng {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-veloce-muted mb-1">Hạt giống (Seed)</label>
                  <input
                    type="number"
                    min={1}
                    max={64}
                    value={tSeed}
                    onChange={(e) => setTSeed(Number(e.target.value))}
                    className="tactical-input w-full px-3 py-2 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-mono text-veloce-muted mb-1">Đội trưởng</label>
                <input
                  value={tCaptain}
                  onChange={(e) => setTCaptain(e.target.value)}
                  className="tactical-input w-full px-3 py-2 rounded-xl text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-mono text-veloce-muted mb-1">SĐT / Zalo</label>
                  <input
                    value={tPhone}
                    onChange={(e) => setTPhone(e.target.value)}
                    className="tactical-input w-full px-3 py-2 rounded-xl text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-veloce-muted mb-1">Trạng thái Cọc</label>
                  <select
                    value={tDeposit}
                    onChange={(e) => setTDeposit(e.target.value)}
                    className="tactical-input w-full px-3 py-2 rounded-xl text-xs font-mono"
                  >
                    <option value="UNPAID">Chưa đóng cọc</option>
                    <option value="PAID">Đã đóng cọc</option>
                    <option value="REFUNDED">Đã hoàn cọc</option>
                  </select>
                </div>
              </div>
            </div>

            {/* ROSTER EDITOR */}
            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-bold uppercase text-veloce-silver">
                  Danh sách thành viên ({tRoster.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setTRoster((prev) => [
                      ...prev,
                      {
                        name: `Dự bị ${prev.length + 1}`,
                        studentId: "",
                        ign: "",
                        uid: "",
                        role: prev.length < 5 ? "MAIN" : "SUB",
                        checkedIn: false,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white"
                >
                  <UserPlus className="w-3 h-3" /> Thêm thành viên
                </button>
              </div>
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {tRoster.map((p, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      value={p.name}
                      onChange={(e) => {
                        const next = [...tRoster];
                        next[idx] = { ...p, name: e.target.value };
                        setTRoster(next);
                      }}
                      placeholder="Họ tên"
                      className="col-span-3 tactical-input px-2 py-1.5 rounded-lg text-[11px]"
                    />
                    <input
                      value={p.ign}
                      onChange={(e) => {
                        const next = [...tRoster];
                        next[idx] = { ...p, ign: e.target.value };
                        setTRoster(next);
                      }}
                      placeholder="IGN"
                      className="col-span-3 tactical-input px-2 py-1.5 rounded-lg text-[11px] font-mono"
                    />
                    <input
                      value={p.uid}
                      onChange={(e) => {
                        const next = [...tRoster];
                        next[idx] = { ...p, uid: e.target.value };
                        setTRoster(next);
                      }}
                      placeholder={isVal ? "RiotID#TAG" : "OpenID"}
                      className="col-span-3 tactical-input px-2 py-1.5 rounded-lg text-[11px] font-mono"
                    />
                    <select
                      value={p.role}
                      onChange={(e) => {
                        const next = [...tRoster];
                        next[idx] = { ...p, role: e.target.value === "SUB" ? "SUB" : "MAIN" };
                        setTRoster(next);
                      }}
                      className="col-span-2 tactical-input px-1.5 py-1.5 rounded-lg text-[10px] font-mono"
                    >
                      <option value="MAIN">CHÍNH</option>
                      <option value="SUB">DỰ BỊ</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setTRoster((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 p-1.5 text-veloce-muted hover:text-rose-400 flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setCreatingTeam(false);
                  setEditingTeam(null);
                }}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/12 text-xs text-veloce-silver font-semibold"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={busy}
                className="tactical-btn-primary px-5 py-2 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                {busy ? "Đang lưu..." : editingTeam ? "Lưu thay đổi" : "Tạo Đội tuyển"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: CREATE / EDIT TFT PLAYER */}
      {(creatingTft || editingTft) && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form onSubmit={saveTftPlayer} className="hud-card-active rounded-3xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-white">
                {editingTft ? "Chỉnh sửa Kỳ thủ TFT" : "Thêm Kỳ thủ TFT mới"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setCreatingTft(false);
                  setEditingTft(null);
                }}
                className="p-1.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-veloce-silver"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-mono text-veloce-muted mb-1">Họ tên Kỳ thủ *</label>
                <input
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="VD: Nguyễn Minh Khôi"
                  className="tactical-input w-full px-3 py-2 rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono text-veloce-muted mb-1">Riot ID (Name#TAG) *</label>
                <input
                  required
                  value={pRiot}
                  onChange={(e) => setPRiot(e.target.value)}
                  placeholder="VD: KhoiTFT#VN2"
                  className="tactical-input w-full px-3 py-2 rounded-xl text-xs font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-mono text-veloce-muted mb-1">MSSV</label>
                  <input
                    value={pSid}
                    onChange={(e) => setPSid(e.target.value)}
                    className="tactical-input w-full px-3 py-2 rounded-xl text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-veloce-muted mb-1">Khoa / Đơn vị</label>
                  <input
                    value={pFaculty}
                    onChange={(e) => setPFaculty(e.target.value)}
                    className="tactical-input w-full px-3 py-2 rounded-xl text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setCreatingTft(false);
                  setEditingTft(null);
                }}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/12 text-xs text-veloce-silver font-semibold"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={busy}
                className="tactical-btn-primary px-5 py-2 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                {busy ? "Đang lưu..." : editingTft ? "Lưu thay đổi" : "Thêm Kỳ thủ"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
