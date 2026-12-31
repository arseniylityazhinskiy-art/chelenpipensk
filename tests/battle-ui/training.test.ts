import { expect,it } from "vitest";
import { lessonCards, restoreLesson, trainingBattle } from "@/lib/game/training";
import { activeFighter,abilityState } from "@/lib/battle/v11/engine";

for (const first of lessonCards) {
  const others=lessonCards.filter(id=>id!==first);
  for (const team of [[first,...others],[first,...others.reverse()]]) {
    it("тренировка до победы " + team.join(","),()=>{
      const start=trainingBattle({team,step:"ability"});
      expect(activeFighter(start)?.cardId).toBe("C005");
      expect(abilityState(start,activeFighter(start)!).usable).toBe(true);
      const attack=trainingBattle({team,step:"attack"});
      expect(activeFighter(attack)?.side).toBe(0);
      expect(attack.od).toBe(2);
      for (const target of ["1-0","1-1","1-2"]) {
        const choice={team,target,step:"defend"} as const;
        expect(restoreLesson(JSON.stringify(choice))).toEqual(choice);
        const defend=trainingBattle(choice);
        expect(defend.od).toBe(1);
        expect(defend.fighters[target].hp).toBeLessThan(attack.fighters[target].hp);
        expect(trainingBattle({...choice,step:"finish"}).fighters[defend.activeUid!].defending).toBe(true);
        expect(trainingBattle({...choice,step:"result"}).winner).toBe(0);
      }
    });
  }
}
it("не доверяет повреждённому прогрессу",()=>{
  for(const raw of ["{",'{"step":"finish","team":[]}', '{"step":"team","team":["C005","C005"]}'])
    expect(restoreLesson(raw).step).toBe("pack");
});
