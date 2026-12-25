import { t } from "../i18n/i18n";
import { firstTurnName, REGIONAL } from "../rulesets";
import type { RegionalId, Settings } from "../rulesets";
import type { Wind } from "../score/tiles";
import { Button, Choice, Muted, Row, Stepper, Switch, Title, Toggles } from "../ui";
import { possibleIn } from "../hand/draft";
import type { Draft } from "../hand/draft";
import { useLook, windName } from "../look/names";

// In the order they are numbered on the tiles.
const FLOWERS = [t("Plum"), t("Orchid"), t("Mum"), t("Bamboo"), t("Spring"), t("Summer"), t("Autumn"), t("Winter")];
const ANIMALS = [t("Cat"), t("Mouse"), t("Rooster"), t("Centipede")];
const FLAGS = ["lastTile", "afterKan", "robbedKan", "lastOfKind", "firstTurn"] as const;

interface FormProps {
  readonly draft: Draft;
  readonly set: (change: Partial<Draft>) => void;
}

const WonBy = ({ draft, set }: FormProps) => (
  <Row label={t("Won by")}>
    <Choice
      label={t("Won by")} value={draft.win} onChange={(win) => set({ win })}
      options={[["ron", t("Discard")], ["tsumo", t("Self-draw")]]}
    />
  </Row>
);

interface RegionalFormProps extends FormProps {
  readonly id: RegionalId;
  readonly settings: Settings;
  readonly onSettings: (settings: Settings) => void;
  /** Flowers and animals a photo may have got wrong. */
  readonly unsure: Pick<Draft, "flowers" | "animals">;
  readonly onChecked: () => void;
}

/** How the hand was won, under every ruleset but riichi and American. */
export const RegionalForm = ({ id, draft, set, settings, onSettings, unsure, onChecked }: RegionalFormProps) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  useLook();
  const windOptions = [0, 1, 2, 3].map((wind) => [String(wind), windName(wind)] as const);
  const rules = REGIONAL[id];
  const can = possibleIn(id, draft);
  const selfDrawn = draft.win === "tsumo";
  const names = {
    lastTile: selfDrawn ? t("Last tile of the wall") : t("Last discard"),
    afterKan: id === "china" ? t("Replacement after a kong") : t("Replacement tile"),
    robbedKan: t("Robbed a kong"),
    lastOfKind: t("Other three already showing"),
    firstTurn: firstTurnName(id, selfDrawn, draft.seatWind) ?? "",
  };
  return (
    <>
      <section aria-label={t("Win")} data-rows>
        <Title>{t("How it was won")}</Title>
        <WonBy draft={draft} set={set} />
        <Row label={t("Seat")}>
          <Choice
            label={t("Seat wind")} value={String(draft.seatWind)} options={windOptions}
            onChange={(wind) => set({ seatWind: Number(wind) as Wind })}
          />
        </Row>
        <Row label={t("Round")}>
          <Choice
            label={t("Round wind")} value={String(draft.roundWind)} options={windOptions}
            onChange={(wind) => set({ roundWind: Number(wind) as Wind })}
          />
        </Row>
        {FLAGS.filter((flag) => can[flag]).map((flag) => (
          <Row key={flag} label={names[flag]}>
            <Switch label={names[flag]} checked={draft[flag]} onChange={(on) => set({ [flag]: on })} />
          </Row>
        ))}
        {id === "taiwan" && (
          <>
            {!selfDrawn && draft.seatWind !== 0 && (
              <Row label={t("Dealer discarded it")}>
                <Switch label={t("Dealer discarded it")} checked={draft.dealerDiscarded} onChange={(dealerDiscarded) => set({ dealerDiscarded })} />
              </Row>
            )}
            <Row label={t("Dealer’s repeats")}>
              <Stepper label={t("dealer repeats")} value={draft.repeats} onChange={(repeats) => set({ repeats })} />
            </Row>
          </>
        )}
      </section>
      <section aria-label={t("Flowers")} data-flowers>
        <Title>{rules.animals ? t("Flowers and animals") : t("Flowers")}</Title>
        <Toggles label={t("Flowers")} names={FLOWERS} unsure={unsure.flowers} value={draft.flowers} onChange={(flowers) => set({ flowers })} />
        {rules.animals && <Toggles label={t("Animals")} names={ANIMALS} unsure={unsure.animals} value={draft.animals} onChange={(animals) => set({ animals })} />}
        {unsure.flowers.length + unsure.animals.length > 0 && (
          <Row label={t("Outlined ones were hard to read")}><Button onClick={onChecked}>{t("They’re right now")}</Button></Row>
        )}
        <Muted>{t("Scan them with the hand, then check them here. Tap to change.")}</Muted>
      </section>
      <section aria-label={t("House rules")}>
        <Title>{t("House rules")}</Title>
        {rules.settings.map(({ key, label: english, from, to }) => { const label = t(english); return (
          <Row key={key} label={label}>
            {from === 0 && to === 1 ? (
              <Switch label={label} checked={settings[key] === 1} onChange={(on) => onSettings({ ...settings, [key]: Number(on) })} />
            ) : (
              <Stepper label={label} value={settings[key]!} from={from} to={to} onChange={(value) => onSettings({ ...settings, [key]: value })} />
            )}
          </Row>
        ); })}
      </section>
    </>
  );
};

/** Only the payments, because the hands themselves are on a card that is sold each year. */
export const AmericanForm = ({ draft, set }: FormProps) => (
  <section aria-label={t("Win")} data-rows>
    <Title>{t("How it was won")}</Title>
    <Row label={t("Value on your card")}>
      <Stepper label={t("value")} value={draft.cardValue} from={5} to={150} by={5} onChange={(cardValue) => set({ cardValue })} />
    </Row>
    <WonBy draft={draft} set={set} />
    <Row label={t("No jokers")}>
      <Switch label={t("No jokers")} checked={draft.jokerless} onChange={(jokerless) => set({ jokerless })} />
    </Row>
    <Muted>
      {t("Find the hand on this year’s card and enter its value. The card is copyrighted, so the app can’t check the tiles for you. Leave “No jokers” off for singles and pairs hands, which don’t get that bonus.")}
    </Muted>
  </section>
);
