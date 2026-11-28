// The layout around the panes, as the omarchy mods draw it: the top bar, the left column (toolbar, spaces,
// agents, Spotify) and the tab bar. Names and numbers are made up.
import { useCurrentFrame } from "remotion";
import { C, TOP, T } from "./theme";
import { Box, Dot, Gap, Icon, Logo } from "./ui";

const B = ({ children, color = C.fg }: { children: React.ReactNode; color?: string }) => <b style={{ color, fontWeight: 700 }}>{children}</b>;

const Meter = ({ value }: { value: number }) => (
  <div style={{ width: 96, height: 8, background: C.border }}><div style={{ width: `${value}%`, height: "100%", background: C.coral }} /></div>
);

export const TopBar = () => {
  const frame = useCurrentFrame();
  const ram = 452 + Math.round(9 * Math.sin(frame / 13)), cpu = 18 + Math.round(9 * Math.abs(Math.sin(frame / 19)));
  return (
    <div style={{ height: TOP, display: "flex", alignItems: "center", fontSize: 12.5, color: C.dim, paddingRight: 10 }}>
      <div style={{ width: 70 }} />
      <Icon name="omarchy" size={15} color={C.gold} />
      <Icon name="sidebar" size={15} style={{ marginLeft: 20 }} />
      <Icon name="globe" size={15} style={{ marginLeft: 20 }} />
      <Icon name="search" size={15} style={{ marginLeft: 20 }} />
      <div style={{ width: 2, height: 16, background: C.border, margin: "0 18px 0 26px" }} />
      <B>~</B>
      <div style={{ flex: 1 }} />
      <span>USD/COP&nbsp;</span><B>3.575</B><span style={{ color: C.green }}>&nbsp;▼0,06%</span>
      <div style={{ width: 2, height: 16, background: C.border, margin: "0 16px" }} />
      <span>RAM&nbsp;</span><B>{ram} MB</B><span style={{ marginLeft: 12 }}>CPU&nbsp;</span><B>{cpu}%</B>
      <div style={{ flex: 1 }} />
      <Logo name="claude" size={15} />
      <span style={{ marginLeft: 6 }}><B>Personal</B></span>
      <span style={{ margin: "0 6px" }}>5h</span><Meter value={13} /><B>&nbsp;13%</B>
      <span style={{ margin: "0 6px 0 10px" }}>7d</span><Meter value={19} /><B>&nbsp;19%</B>
    </div>
  );
};

const Row = ({ on, children }: { on?: boolean; children: React.ReactNode }) => (
  <div style={{ height: 26, display: "flex", alignItems: "center", gap: 8, padding: "0 10px", margin: "0 8px",
    background: on ? C.raised : "transparent", borderLeft: `3px solid ${on ? C.gold : "transparent"}` }}>{children}</div>
);

const Title = ({ text, count, icon }: { text: string; count: number; icon: string }) => (
  <div style={{ display: "flex", alignItems: "center", padding: "16px 18px 12px", color: C.dim, fontSize: 12.5 }}>
    <span>{text} {count}</span><div style={{ flex: 1 }} /><Icon name={icon} size={14} color={C.dim} />
  </div>
);

export const LeftColumn = () => {
  const frame = useCurrentFrame();
  const working = frame < T.nvim;
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", fontSize: 12.5 }}>
      <Box style={{ height: 33, display: "flex", alignItems: "center", justifyContent: "space-around", padding: "0 10px" }}>
        <Icon name="settings" /><Icon name="keyboard" />
        <div style={{ position: "relative" }}><Icon name="layers" /><div style={{ position: "absolute", top: -4, right: -6 }}><Dot color={C.gold} size={6} /></div></div>
        <Icon name="plus" />
      </Box>
      <Gap />
      <Box style={{ flex: 1.15 }}>
        <Title text="spaces" count={2} icon="plus" />
        <Row><Icon name="monitor" size={13} color={C.dim} /><span style={{ color: C.muted, flex: 1 }}>This Mac</span><Dot color={C.green} /><Icon name="chevron-down" size={12} color={C.dim} /></Row>
        <Row on><span style={{ background: C.gold, color: C.pane, padding: "0 5px", fontWeight: 700 }}>1</span><B>kdesk</B><div style={{ flex: 1 }} /><Dot color={C.cyan} /></Row>
        <Row><span style={{ color: C.dim }}>&nbsp;</span><span style={{ color: C.muted, paddingLeft: 16 }}>api</span></Row>
        <Row><Icon name="server" size={13} color={C.dim} /><span style={{ color: C.muted, flex: 1 }}>devbox</span><Dot color={C.green} /><Icon name="chevron-right" size={12} color={C.dim} /></Row>
      </Box>
      <Gap />
      <Box style={{ flex: 1 }}>
        <Title text="agents" count={1} icon="clock" />
        <div style={{ padding: "0 18px 8px", color: working ? C.cyan : C.muted }}>{working ? "working" : "idle"} <span style={{ color: C.dim }}>1</span></div>
        <Row on><Logo name="claude" size={15} /><B>kdesk</B><div style={{ flex: 1 }} /><Dot color={working ? C.cyan : C.dim} /></Row>
      </Box>
      <Gap />
      <Spotify />
    </div>
  );
};

const Spotify = () => {
  const frame = useCurrentFrame();
  const progress = 0.42 + frame / 3000;
  return (
    <Box style={{ height: 162, position: "relative", padding: 12,
      background: `linear-gradient(135deg, #1d2b4a 0%, #0f1426 55%, #2a1838 100%)` }}>
      <div style={{ display: "flex", gap: 10 }}>
        <div style={{ width: 50, height: 50, flex: "none", background: "linear-gradient(135deg, #ff7a59, #b14bd6 55%, #2b6cf0)" }} />
        <div style={{ minWidth: 0 }}>
          <B>NIGHT DRIVE</B>
          <div style={{ color: C.muted, marginTop: 4 }}>Synth Club</div>
          <div style={{ color: C.green, marginTop: 4, fontSize: 11.5 }}>Playing</div>
        </div>
      </div>
      <div style={{ position: "relative", height: 3, background: C.border, marginTop: 14 }}>
        <div style={{ width: `${progress * 100}%`, height: "100%", background: C.fg }} />
        <div style={{ position: "absolute", left: `calc(${progress * 100}% - 5px)`, top: -4, width: 10, height: 10, borderRadius: 5, background: C.fg }} />
      </div>
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 22, marginTop: 14 }}>
        <Icon name="prev" size={13} color={C.muted} /><Icon name="play" size={15} color={C.fg} /><Icon name="next" size={13} color={C.muted} />
      </div>
      <div style={{ display: "flex", gap: 3, marginTop: 12 }}>
        {Array.from({ length: 10 }, (_, i) => <div key={i} style={{ flex: 1, height: 6, background: i < 6 ? C.fg : C.border }} />)}
      </div>
    </Box>
  );
};

const Tab = ({ icon, logo, name, on, busy }: { icon?: string; logo?: string; name: string; on: boolean; busy?: boolean }) => (
  <div style={{ height: "100%", display: "flex", alignItems: "center", gap: 9, padding: "0 12px", minWidth: 150,
    border: `2px solid ${on ? C.gold : "transparent"}`, borderRight: on ? `2px solid ${C.gold}` : `1px solid ${C.border}`, boxSizing: "border-box" }}>
    {logo === "nvim" ? <Icon name="nvim" size={14} color="#57A143" /> : logo ? <Icon name={logo} size={14} color={C.muted} /> : <Icon name={icon!} size={14} color={C.muted} />}
    <span style={{ color: on ? C.fg : C.muted, fontWeight: on ? 700 : 400, flex: 1 }}>{name}</span>
    {busy && <Icon name="spinner" size={14} color={C.cyan} />}
    <Icon name="x" size={12} color={C.dim} />
  </div>
);

const Panel = ({ icon, name, on }: { icon: string; name: string; on?: boolean }) => (
  <div style={{ height: "100%", display: "flex", alignItems: "center", gap: 8, padding: "0 16px",
    borderLeft: `1px solid ${C.border}`, background: on ? C.fg + "2e" : C.fg + "0a", color: on ? C.fg : C.muted }}>
    <Icon name={icon} size={14} color={on ? C.fg : C.muted} />{name}
  </div>
);

export const TabBar = ({ account }: { account: string }) => {
  const frame = useCurrentFrame();
  const nvim = frame >= T.nvim;
  return (
    <Box style={{ height: 33, display: "flex", alignItems: "stretch", fontSize: 13 }}>
      <Tab logo="shell" name="kdesk install" on={!nvim} busy={!nvim && frame >= T.steps} />
      {nvim && <Tab logo="nvim" name="nvim" on />}
      <div style={{ width: 34, display: "flex", alignItems: "center", justifyContent: "center", borderRight: `1px solid ${C.border}` }}><Icon name="plus" size={13} color={C.dim} /></div>
      <div style={{ flex: 1 }} />
      <Panel icon="github" name={account} />
      <Panel icon="files" name="Files" on={frame >= T.files} />
      <Panel icon="ports" name="Ports" />
      <Panel icon="docker" name="Docker" />
      <Panel icon="notes" name="Notes" />
    </Box>
  );
};
