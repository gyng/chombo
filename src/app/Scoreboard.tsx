import { t } from "../i18n/i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { canRiichi, correct, PLAYERS, placeOf, seatWind, toggleRiichi } from "../game/game";
import type { Game, Player, PlayedHand } from "../game/game";
import { Button, Choice, Grid, IconAction, Menu, Muted, Row, Sheet, Stepper } from "../ui";
import s from "./board.module.css";
import { clack } from "../look/feel";
import { useLook, windName } from "../look/names";
import { PLACES, rename, useNames } from "./players";
import { Points } from "./Points";
import { LANDS, slide, still } from "./sticks";
import { TileFace } from "../look/TileFace";
import { Clock, TimerSheet } from "./Timer";
import { formatPoints, signed } from "../look/words";

/** What the seats are for right now. */
export type Asking =
  | { readonly for: "riichi" }
  | { readonly for: "tenpai"; readonly ready: readonly Player[]; readonly onChange: (ready: readonly Player[]) => void }
  | {
    readonly for: "win"; readonly winner: Player | null;
    /** Who the winning tile came from: the winner, if they drew it. */
    readonly source: Player | null;
    /** Who has already won on this discard. */
    readonly earlier: readonly Player[];
    /** Someone else won on it too. Null until this hand is scored, and left out if nobody else can have. */
    readonly onMore?: (() => void) | null;
    readonly onWinner: (player: Player) => void; readonly onSource: (player: Player) => void;
    readonly onChange: () => void;
  };

interface ScoreboardProps {
  readonly game: Game;
  readonly hands: readonly PlayedHand[];
  /** Four seats around the table, rather than one row. */
  readonly big: boolean;
  readonly asking: Asking;
  /** Something is in front, so keep the news for when it has gone. */
  readonly covered: boolean;
  readonly canUndo: boolean;
  readonly onPlay: (game: Game) => void;
  /** Someone has just declared riichi. */
  readonly onRiichi: () => void;
  readonly onAbort: () => void;
  readonly onUndo: () => void;
  readonly onEnd: () => void;
  readonly onSave: () => void;
  /** Show the saved games. */
  readonly onPast: () => void;
}

/** A wind as its tile, beside its name. */
const WindTile = ({ wind }: { readonly wind: number }) => (
  <span className={s.windTile} aria-hidden="true"><TileFace tile={{ kind: 27 + wind, red: false }} /></span>
);

interface FixProps {
  readonly game: Game;
  readonly names: readonly string[];
  readonly onPlay: (game: Game) => void;
  readonly onClose: () => void;
}

/** Points put right by hand, with how far everyone is from whoever was tapped. */
const FixPoints = ({ game, names, player, onPlay, onClose }: FixProps & { readonly player: Player }) => {
  const [points, setPoints] = useState<readonly number[]>(game.points);
  const [chosen, setChosen] = useState<number>(player);
  return (
    <Sheet
      title={t("Points")}
      onClose={() => {
        if (points.some((value, i) => value !== game.points[i])) onPlay(correct(game, { points: points as unknown as Game["points"] }));
        onClose();
      }}
    >
      <Points
        names={names} points={points} chosen={chosen} onChoose={setChosen} onChange={setPoints}
        expected={100_000 - game.sticks * 1000}
        noteFor={(other) => (other === chosen ? t("Gap") : signed(points[other]! - points[chosen]!) || t("Level"))}
      />
    </Sheet>
  );
};

/** The round, dealer, honba and sticks put right by hand. */
const FixHand = ({ game, names, onPlay, onClose }: FixProps) => {
  "use no memo"; // The names of the winds depend on a setting.
  const [right, setRight] = useState({ roundWind: game.roundWind, dealer: game.dealer, honba: game.honba, sticks: game.sticks });
  const set = (change: Partial<typeof right>) => setRight({ ...right, ...change });
  return (
    <Sheet
      title={t("This hand")}
      onClose={() => {
        if (Object.entries(right).some(([key, value]) => game[key as keyof typeof right] !== value)) onPlay(correct(game, right));
        onClose();
      }}
    >
      <Row label={t("Honba")}><Stepper label={t("honba")} value={right.honba} onChange={(honba) => set({ honba })} /></Row>
      <Row label={t("Riichi sticks")}><Stepper label={t("riichi sticks")} value={right.sticks} onChange={(sticks) => set({ sticks })} /></Row>
      <Row label={t("Round")}>
        <Choice
          label={t("Round")} fill value={String(right.roundWind)} options={PLAYERS.map((wind) => [String(wind), windName(wind)] as const)}
          onChange={(wind) => set({ roundWind: Number(wind) as Game["roundWind"] })}
        />
      </Row>
      <Row label={t("Dealer")}>
        <span className={s.dealers} role="group" aria-label={t("Dealer")}>
          {PLAYERS.map((player) => (
            <Button key={player} look={right.dealer === player ? "primary" : "plain"} aria-pressed={right.dealer === player} onClick={() => set({ dealer: player })}>{names[player]}</Button>
          ))}
        </span>
      </Row>
    </Sheet>
  );
};

/** Counts from the old number to the new one, as the sticks arrive. */
const Count = ({ value }: { readonly value: number }) => {
  const place = useRef<HTMLSpanElement>(null), before = useRef(value);
  useLayoutEffect(() => {
    const from = before.current, shown = place.current!;
    before.current = value;
    if (from === value || still()) return;
    const start = performance.now() + (Math.abs(value - from) > 1000 ? LANDS * 0.7 : 0);
    let frame = 0;
    const tick = (now: number) => {
      const done = Math.min(1, Math.max(0, (now - start) / 700));
      shown.textContent = formatPoints(Math.round((from + (value - from) * (1 - (1 - done) ** 3)) / 100) * 100);
      if (done < 1) frame = requestAnimationFrame(tick);
    };
    tick(performance.now());
    return () => { cancelAnimationFrame(frame); shown.textContent = formatPoints(value); };
  }, [value]);
  return <span ref={place}>{formatPoints(value)}</span>;
};

export const Scoreboard = ({ game: latest, hands, big, asking, covered, canUndo, onPlay, onRiichi, onAbort, onUndo, onEnd, onSave, onPast }: ScoreboardProps) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  useLook();
  const names = useNames();
  const [open, setOpen] = useState<"hands" | "timer" | "hand" | Player | null>(null);
  const close = () => setOpen(null);
  // Points move once the win has been celebrated, where they can be seen.
  const [game, setGame] = useState(latest);
  if (!covered && game !== latest) {
    setGame(latest);
  }

  const board = useRef<HTMLElement>(null), before = useRef(game);
  useEffect(() => {
    const old = before.current;
    before.current = game;
    if (old === game) return;
    const at = (player: Player) => board.current!.querySelector(`[data-player="${player}"]`)!;
    const moved = PLAYERS.map((player) => game.points[player] - old.points[player]);
    const winners = PLAYERS.filter((player) => moved[player]! > 0);
    if (PLAYERS.some((player) => game.riichi[player] && !old.riichi[player])) clack("table", 1, 0.18);
    if (winners.length === 0) return;
    for (const player of PLAYERS) {
      const lost = -moved[player]!;
      if (lost <= 0) continue;
      const each = Math.min(6, Math.ceil(lost / 2000 / winners.length));
      for (const winner of winners) slide(at(player), at(winner), each);
    }
    const pot = old.sticks - game.sticks;
    // A riichi taken back also shrinks the pot, but nobody loses by it.
    if (pot > 0 && game.riichi.every((declared) => !declared)) slide(board.current!.querySelector("[data-middle]")!, at(winners[0]!), Math.min(4, pot), 160);
  }, [game]);

  const best = game.over ? PLAYERS.find((player) => placeOf(game, player) === 0) : null;
  const noteFor = (player: Player): { text: string; strong?: boolean } => {
    if (game.over) return { text: PLACES[placeOf(game, player)]!, strong: true };
    if (asking.for === "win" && asking.earlier.length > 0) {
      if (player === asking.winner || asking.earlier.includes(player)) return { text: t("Ron"), strong: true };
      return { text: player === asking.source ? t("Pays") : "" };
    }
    if (asking.for === "win" && asking.winner !== null) {
      if (player === asking.winner) return { text: asking.source === null ? t("Won") : asking.source === player ? t("Tsumo") : t("Ron"), strong: true };
      return { text: player === asking.source ? t("Pays") : asking.source === asking.winner ? t("Pays") : "" };
    }
    // The stick lies here instead.
    const change = asking.for === "win" || game.riichi[player] ? 0 : game.change?.[player] ?? 0;
    return { text: change ? signed(change) : "", strong: change > 0 };
  };
  const buttonFor = (player: Player) => {
    if (game.over) return null;
    if (asking.for === "tenpai") {
      const declared = game.riichi[player], ready = declared || asking.ready.includes(player);
      return (
        <Button
          look={ready ? "primary" : "plain"} aria-pressed={ready} disabled={declared}
          onClick={() => asking.onChange(asking.ready.includes(player) ? asking.ready.filter((p) => p !== player) : [...asking.ready, player])}
        >
          {t("Tenpai")}
        </Button>
      );
    }
    if (asking.for === "win" && asking.winner === null && (player === asking.source || asking.earlier.includes(player))) {
      return <Button disabled>{player === asking.source ? t("Threw it") : t("Won")}</Button>;
    }
    if (asking.for === "win" && asking.winner === null) return <Button onClick={() => asking.onWinner(player)}>{t("Won")}</Button>;
    if (asking.for === "win" && asking.source === null) {
      return <Button look={player === asking.winner ? "primary" : "plain"} onClick={() => asking.onSource(player)}>{player === asking.winner ? t("Drew it") : t("Threw it")}</Button>;
    }
    return (
      <Button
        look={game.riichi[player] ? "primary" : "plain"} aria-pressed={game.riichi[player]} disabled={!canRiichi(game, player)}
        onClick={() => {
          if (!game.riichi[player]) onRiichi();
          onPlay(toggleRiichi(game, player));
        }}
      >
        {t("Riichi")}
      </Button>
    );
  };
  const hand = `${windName(game.roundWind)} ${game.dealer + 1}`;

  return (
    <section ref={board} aria-label={t("Game")} className={s.board} data-big={big}>
      <div className={s.seats} data-players>
        <ol>
          {PLAYERS.map((player) => {
            const note = noteFor(player);
            return (
              <li
                key={player} className={s.seat} data-player={player} data-dealer={seatWind(game, player) === 0}
                data-won={best === player}
              >
                {seatWind(game, player) === 0 && <span className={s.dealer}>{t("Dealer")}</span>}
                <p className={s.wind}><WindTile wind={seatWind(game, player)} />{windName(seatWind(game, player))}</p>
                <input
                  value={names[player]}
                  aria-label={t("Name of player {number}", { number: player + 1 })}
                  maxLength={16}
                  onChange={(event) => rename(player, event.target.value)}
                />
                <button type="button" className={s.points} aria-haspopup="dialog" onClick={() => setOpen(player)}>
                  <Count value={game.points[player]} />
                </button>
                <p className={s.note} data-strong={note.strong ?? false}>{note.text ? <span key={note.text}>{note.text}</span> : game.riichi[player] && <i className={s.stick} aria-hidden="true" />}</p>
                {buttonFor(player)}
              </li>
            );
          })}
        </ol>
        <button type="button" className={s.centre} data-middle aria-haspopup="dialog" disabled={game.over} onClick={() => setOpen("hand")}>
          {!game.over && <WindTile wind={game.roundWind} />}
          <strong><span key={hand}>{game.over ? t("Game over") : hand}</span></strong>
          {!game.over && <span>{t("{honba} honba", { honba: game.honba })}</span>}
          {!game.over && <span className={s.pot}><span className={s.stick} aria-hidden="true" />{t("{count} sticks", { count: game.sticks, one: "{count} stick" })}</span>}
        </button>
        {big && <Clock />}
        <span className={s.options}>
          <Menu
            items={[
              { label: t("Undo"), disabled: !canUndo, onSelect: onUndo },
              { label: t("Hands so far"), disabled: hands.length === 0, onSelect: () => setOpen("hands") },
              { label: t("Timer"), onSelect: () => setOpen("timer") },
              ...(game.over ? [] : [{ label: t("Aborted hand"), onSelect: onAbort }]),
              { label: t("Save result"), disabled: hands.length === 0, onSelect: onSave },
              { label: t("Past games"), onSelect: onPast },
              { label: "End game", onSelect: onEnd },
            ]}
          >
            <IconAction icon="more" aria-label={t("Game options")} />
          </Menu>
        </span>
      </div>
      {asking.for === "win" && asking.winner !== null && !big && (
        <div className={s.ask}>
          <p>
            {asking.source === null ? names[asking.winner]
              : asking.source === asking.winner ? t("{who} by tsumo", { who: names[asking.winner]! })
              : t("{who} from {from}", { who: names[asking.winner]!, from: names[asking.source]! })}
          </p>
          <span className={s.askButtons}>
            <Button onClick={asking.onChange}>{t("Change")}</Button>
            {asking.onMore !== undefined && <Button disabled={asking.onMore === null} onClick={asking.onMore ?? undefined}>{t("Add winner")}</Button>}
          </span>
        </div>
      )}
      {/* Always there, so the table stays put from step to step. */}
      {big && (
        <div className={s.hint}>
          {asking.for === "riichi" && hands.length === 0 && <Muted>{t("Tap a name, the points or the middle to change them.")}</Muted>}
        </div>
      )}
      {open === "timer" && <TimerSheet onClose={close} />}
      {open === "hand" && <FixHand game={latest} names={names} onPlay={onPlay} onClose={close} />}
      {typeof open === "number" && <FixPoints game={latest} names={names} player={open} onPlay={onPlay} onClose={close} />}
      {open === "hands" && (
        <Sheet title={t("Hands so far")} onClose={close}>
          <Grid
            label={t("Hands so far")} columns={["", ...names]}
            rows={hands.map(({ roundWind, dealer, honba, change, corrected }) => [
              corrected ? t("Changed") : `${windName(roundWind)} ${dealer + 1}${honba ? t(", {honba} honba", { honba }) : ""}`, ...change.map((value) => (value === 0 ? "–" : signed(value))),
            ])}
          />
        </Sheet>
      )}
    </section>
  );
};
