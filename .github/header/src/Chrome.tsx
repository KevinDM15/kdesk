// The layout around the panes, as the omarchy mods draw it: the top bar with its chips, the left column (toolbar,
// spaces, agents, Spotify) and the tab bar with its pill tabs and panel buttons. Names and numbers are made up.
import { useCurrentFrame } from "remotion";
import { C, TOP, T } from "./theme";
import { Box, Chip, Dot, Gap, Icon, Logo } from "./ui";

const B = ({ children, color = C.fg }: { children: React.ReactNode; color?: string }) => <b style={{ color, fontWeight: 700 }}>{children}</b>;

const Meter = ({ value }: { value: number }) => (
  <div style={{ width: 96, height: 7, borderRadius: 4, background: C.border, overflow: "hidden" }}>
    <div style={{ width: `${value}%`, height: "100%", borderRadius: 4, background: C.coral }} />
  </div>
);

export const TopBar = () => {
  const frame = useCurrentFrame();
  const ram = 452 + Math.round(9 * Math.sin(frame / 13)), cpu = 18 + Math.round(9 * Math.abs(Math.sin(frame / 19)));
  // The kdesk chip counts what the installer restored and nvim changed; Save waits for a click.
  const changes = frame >= T.marks ? 2 : frame >= T.nvim ? 1 : 0;
  return (
    <div style={{ height: TOP, display: "flex", alignItems: "center", gap: 0, fontSize: 12.5, color: C.dim, paddingRight: 10 }}>
      <div style={{ width: 82 }} />
      <Icon name="omarchy" size={15} color={C.accent} />
      <Icon name="sidebar" size={15} style={{ marginLeft: 20 }} />
      <Icon name="globe" size={15} style={{ marginLeft: 20 }} />
      <Icon name="search" size={15} style={{ marginLeft: 20 }} />
      <div style={{ width: 1, height: 16, background: C.border, margin: "0 14px 0 22px" }} />
      <B>~</B>
      <Chip style={{ marginLeft: 12 }}><span>USD/COP</span><B>3.575</B><span style={{ color: C.green, marginLeft: -2 }}>▲0,06%</span></Chip>
      <Chip style={{ marginLeft: 6 }}><span>RAM</span><B>{ram} MB</B><span style={{ marginLeft: 4 }}>CPU</span><B>{cpu}%</B></Chip>
      <div style={{ flex: 1 }} />
      <Chip style={{ paddingRight: 3 }}>
        <Dot color={changes ? C.accent : C.dim} size={6} round /><span>kdesk</span>
        <B>{changes ? `${changes} change${changes > 1 ? "s" : ""}` : "saved"}</B>
        {changes > 0 && <span style={{ background: C.accent, color: C.fg, fontWeight: 700, padding: "2px 8px", borderRadius: 5 }}>Save</span>}
      </Chip>
      <div style={{ width: 26 }} />
      <Logo name="claude" size={15} />
      <span style={{ marginLeft: 6 }}><B>Personal</B></span>
      <span style={{ margin: "0 6px" }}>5h</span><Meter value={13} /><B>&nbsp;13%</B>
      <span style={{ margin: "0 6px 0 10px" }}>7d</span><Meter value={19} /><B>&nbsp;19%</B>
    </div>
  );
};

const Row = ({ on, children }: { on?: boolean; children: React.ReactNode }) => (
  <div style={{ position: "relative", height: 26, display: "flex", alignItems: "center", gap: 8, padding: "0 8px", margin: "0 10px 2px",
    borderRadius: 6, background: on ? C.raised : "transparent" }}>
    {on && <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 2, background: C.accent }} />}
    {children}
  </div>
);

// The number badge of a space: filled with the accent when it is the active one.
const Num = ({ n, on }: { n: number; on?: boolean }) => (
  <div style={{ width: 16, height: 16, flex: "none", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 5,
    fontSize: 10.5, fontWeight: 700, background: on ? C.accent : "transparent", color: on ? C.fg : C.dim,
    border: on ? "none" : `1px solid ${C.border}`, boxSizing: "border-box" }}>{n}</div>
);

const Title = ({ text, count, icon }: { text: string; count: number; icon: string }) => (
  <div style={{ display: "flex", alignItems: "center", padding: "14px 18px 8px", color: C.dim, fontSize: 12 }}>
    <span>{text} {count}</span><div style={{ flex: 1 }} /><Icon name={icon} size={14} color={C.dim} />
  </div>
);

const Machine = ({ icon, name, dot, open }: { icon: string; name: string; dot: string; open: boolean }) => (
  <div style={{ height: 24, display: "flex", alignItems: "center", gap: 6, padding: "0 6px", margin: "0 8px", color: C.dim, fontSize: 11 }}>
    <Icon name={icon} size={13} color={C.dim} /><span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
    <Dot color={dot} size={6} round /><Icon name={open ? "chevron-down" : "chevron-right"} size={11} color={C.dim} />
  </div>
);

const Idle = () => <div style={{ width: 7, height: 7, flex: "none", borderRadius: 7, border: `1px solid ${C.dim}`, boxSizing: "border-box" }} />;

export const LeftColumn = () => {
  const frame = useCurrentFrame();
  const working = frame < T.nvim;
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", fontSize: 12.5 }}>
      <Box style={{ height: 33, display: "flex", alignItems: "center", justifyContent: "space-around", padding: "0 8px" }}>
        <Icon name="settings" /><Icon name="keyboard" />
        <div style={{ position: "relative" }}><Icon name="layers" /><div style={{ position: "absolute", top: -3, right: -5 }}><Dot color={C.accent} size={6} round /></div></div>
        <Icon name="plus" /><Icon name="restore" />
      </Box>
      <Gap />
      <Box style={{ flex: 1.15 }}>
        <Title text="spaces" count={3} icon="plus" />
        <Machine icon="monitor" name="This computer" dot={C.green} open />
        <Row on><Num n={1} on /><B>kdesk</B><div style={{ flex: 1 }} /><Dot color={working ? C.yellow : C.dim} /></Row>
        <Row><Num n={2} /><span>api</span></Row>
        <Machine icon="server" name="devbox" dot={C.green} open />
        <Row><Num n={3} /><span>trunk</span></Row>
      </Box>
      <Gap />
      <Box style={{ flex: 1 }}>
        <Title text="agents" count={2} icon="clock" />
        {working && <div style={{ padding: "0 18px 6px", fontSize: 12, color: C.yellow }}>working <span style={{ color: C.dim }}>1</span></div>}
        {working && <Row on><Logo name="claude" size={15} /><B>kdesk</B><div style={{ flex: 1 }} /><Dot color={C.yellow} round /></Row>}
        <div style={{ padding: working ? "8px 18px 6px" : "0 18px 6px", fontSize: 12, color: C.dim }}>idle {working ? 1 : 2}</div>
        {!working && <Row on><Logo name="claude" size={15} /><B>kdesk</B><div style={{ flex: 1 }} /><Idle /></Row>}
        <Row><Logo name="claude" size={15} /><span>trunk</span><div style={{ flex: 1 }} /><span style={{ color: C.dim, fontSize: 11 }}>devbox</span><Idle /></Row>
      </Box>
      <Gap />
      <Spotify />
    </div>
  );
};

const Spotify = () => {
  const frame = useCurrentFrame();
  const progress = 0.42 + frame / 3000;
  const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return (
    <Box style={{ height: 150, position: "relative", padding: "10px 10px 8px", fontSize: 12,
      background: `linear-gradient(160deg, #24243a 0%, #17171e 60%, #2a1f33 100%)` }}>
      <div style={{ display: "flex", gap: 10 }}>
        <div style={{ width: 44, height: 44, flex: "none", borderRadius: 6, background: "linear-gradient(135deg, #ff7a59, #b14bd6 55%, #2b6cf0)" }} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <B>NIGHT DRIVE</B>
          <div style={{ color: C.muted, marginTop: 3 }}>Synth Club</div>
          <div style={{ display: "flex", marginTop: 3, fontSize: 11 }}><span style={{ color: C.dim, flex: 1 }}>Playing</span><span style={{ color: C.blue }}>color</span></div>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10, fontSize: 10.5, color: C.muted }}>
        <span>{time(progress * 195)}</span>
        <div style={{ flex: 1, position: "relative", height: 3, borderRadius: 2, background: C.border }}>
          <div style={{ width: `${progress * 100}%`, height: "100%", borderRadius: 2, background: C.fg }} />
          <div style={{ position: "absolute", left: `calc(${progress * 100}% - 4px)`, top: -3, width: 9, height: 9, borderRadius: 5, background: C.fg }} />
        </div>
        <span>3:15</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-around", alignItems: "center", marginTop: 10 }}>
        <Icon name="shuffle" size={12} color={C.muted} /><Icon name="prev" size={12} color={C.muted} /><Icon name="pause" size={14} color={C.fg} />
        <Icon name="next" size={12} color={C.muted} /><Icon name="repeat" size={12} color={C.muted} />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 3, marginTop: 10, fontSize: 10.5, color: C.muted }}>
        <span style={{ marginRight: 5 }}>vol</span>
        {Array.from({ length: 10 }, (_, i) => <div key={i} style={{ flex: 1, height: 6, borderRadius: 1, background: i < 7 ? C.fg : C.border }} />)}
        <span style={{ marginLeft: 5 }}>68%</span>
      </div>
    </Box>
  );
};

// A pill tab: the active one has the accent border; a busy one spins in the working colour.
const Tab = ({ logo, name, on, busy }: { logo: string; name: string; on: boolean; busy?: boolean }) => (
  <div style={{ height: "100%", display: "flex", alignItems: "center", gap: 9, padding: "0 10px", minWidth: 150, borderRadius: 7,
    border: `1px solid ${on ? C.accent : "transparent"}`, background: on ? "transparent" : C.fg + "0a", boxSizing: "border-box" }}>
    {logo === "nvim" ? <Icon name="nvim" size={14} color="#57A143" /> : logo === "claude" ? <Logo name="claude" size={15} /> : <Icon name={logo} size={14} color={C.muted} />}
    <span style={{ color: on ? C.fg : C.muted, fontWeight: on ? 700 : 400, flex: 1 }}>{name}</span>
    {busy && <Icon name="spinner" size={13} color={C.yellow} />}
    {on && <Icon name="x" size={12} color={C.dim} />}
  </div>
);

const Panel = ({ icon, name, on, menu }: { icon?: string; name: string; on?: boolean; menu?: boolean }) => (
  <div style={{ height: "100%", display: "flex", alignItems: "center", gap: 8, padding: "0 12px", borderRadius: 7,
    background: on ? C.fg + "2e" : C.fg + "0a", color: on ? C.fg : C.muted }}>
    {icon && <Icon name={icon} size={14} color={on ? C.fg : C.muted} />}{name}
    {menu && <Icon name="chevron-down" size={11} color={C.dim} />}
  </div>
);

export const TabBar = ({ account }: { account: string }) => {
  const frame = useCurrentFrame();
  const nvim = frame >= T.nvim;
  return (
    <Box style={{ height: 40, display: "flex", alignItems: "stretch", gap: 5, padding: 5, fontSize: 13 }}>
      <Tab logo="shell" name="kdesk install" on={!nvim} busy={!nvim && frame >= T.steps} />
      {nvim && <Tab logo="nvim" name="nvim" on />}
      <div style={{ width: 34, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 7, background: C.fg + "0a" }}><Icon name="plus" size={13} color={C.dim} /></div>
      <div style={{ flex: 1 }} />
      <div style={{ height: "100%", display: "flex", alignItems: "center", gap: 8, padding: "0 10px", borderRadius: 7,
        border: `1px solid ${C.border}`, boxSizing: "border-box", color: C.fg, fontWeight: 700 }}>
        <Icon name="github" size={15} color={C.fg} />{account}<Icon name="chevron-down" size={11} color={C.dim} />
      </div>
      <Panel icon="files" name="Files" on={frame >= T.files} />
      <Panel icon="notes" name="Notes" />
      <Panel name="More" menu />
    </Box>
  );
};
