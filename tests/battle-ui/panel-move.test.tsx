import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { BattleArena } from "@/app/components/battle/battle-arena";
import { BattlePanel } from "@/app/components/battle/battle-panel";

const move = vi.hoisted(() => vi.fn());
vi.mock("@/app/components/battle/use-battle-controller", () => ({
  useBattleController: () => ({
    authStatus: "authenticated",
    screen: "battle",
    battle: { status: "active" },
    move,
  }),
}));
vi.mock("@/app/components/battle/battle-arena", () => ({
  BattleArena: vi.fn(() => null),
}));

it("BattlePanel forwards both C065 targets and preserves single and untargeted moves", () => {
  renderToStaticMarkup(<BattlePanel onExit={vi.fn()} onCollection={vi.fn()} />);
  const props: ComponentProps<typeof BattleArena> = vi.mocked(BattleArena).mock.calls[0][0];
  props.onMove("ability", "1-2", "0-1");
  props.onMove("ability", "0-2", "1-0");
  props.onMove("attack", "1-0");
  props.onMove("ability", "0-2");
  props.onMove("ability");
  expect(move.mock.calls).toEqual([
    ["ability", "1-2", "0-1"],
    ["ability", "0-2", "1-0"],
    ["attack", "1-0"],
    ["ability", "0-2"],
    ["ability"],
  ]);
});
