# RidePlanner season proposal

**Your team enters every race. You choose the days that matter to you.**

The whole season fits on one card in Races. Its job is to answer “What would be fun to ride today, and why?”

> **Ronde van de Bergen** · Sunday 4 April · 30 min
>
> Your team is fourth, 12 points off the podium.
>
> Last time, the team ahead took the sprint. Try to drop their leader on the Paterberg.
>
> **Ride**　 **Send the team**　 Change duration

This is sample copy. The card would use the actual gap and a rival in the start list. A first ride would just introduce the finish. The date sets the order, never a deadline.

## What to borrow from the WorldTour

The [2027 men's calendar](https://www.uci.org/pressrelease/the-uci-management-committee-reviews-the-development-of-cycling-in-india-and-modifies-provisions-governing-the-participation-of-belarusian-and-russian-athletes-in-international-competitions-in-line-with-the-recommendations-of-the-ioc/3gcQrTKviMYusno70LIePJ) lists 36 events. Paris–Nice and Tirreno–Adriatico overlap in March. A team entering both needs different riders in each. The [UCI participation rule](https://www.uci.org/pressrelease/the-uci-bans-repeated-inhalation-of-carbon-monoxide-and-introduces-measures/vvSYoDzCDZBPjA1dXNoWq) protects the three Grand Tours and five Monuments. Each WorldTeam can miss one other race per season. At most four teams can skip the same event, and each team can use that exception only once per event across 2026–28. Guaranteed invitations for second-division teams are a separate part of the [2027 registration rules](https://www.uci.org/pressrelease/road-cycling-registration-of-uci-professional-teams-for-the-2027-season/6kHhKJ0M2vAEBCe5O0y1HA).

For RidePlanner, guarantee a starter from every team at **all 35 events**. Include the 33 shorter races and the two 21-stage tours. Leave La Vuelta off this calendar. Keep the eight extra local events available for standalone play. Use the existing fictional teams and world roads.

## The first season

1. **Start with six highlights.** Suggest Strade Rosse, Ronde van de Bergen, an Italian mountain stage, a French summit, the Paris finale and Giro delle Foglie. Riders can swap any highlight or enter more days. That first campaign can take as little as six 20-minute sessions.
2. **Choose a ride.** Default to the last 20, 30 or 45 minute setting. Show the course profile and a single tactical clue. The team covers the days between highlights automatically when the rider advances. Offer the full calendar for anyone who wants every start.
3. **Carry one story forward.** After a finish, show the team position, gap to the nearest rival and next decisive road. Reuse the director and the existing team standings. The season ends with a team podium and the rider's best result. One tap starts another season.

Resting leaves the save untouched. Free rides, workouts and practice stay independent. Leave out daily streaks, currencies, transfers and compulsory check-ins.

## How to build it

- Add a small versioned local save with a season seed, schedule cursor, selected highlights, active race ID, assigned riders and results keyed by event and stage. Advance on explicit action. A reload resumes the same start list. Simulate intervening days in one batch, without loading a 3D world.
- Reserve a rider from each of the 12 AI teams plus the player's squad before filling helper slots. Use existing form and terrain preferences. For overlapping races reserve separate lineups first, with at most six riders per AI team across both starts. Let one of the four existing teammates lead a delegated squad. Offer the player only one start at a time.
- Lock each stage race's entry list. For a selected stage, hand the player control of the designated leader for the day. Keep that leader's time, jersey and accumulated results through the handoff. Simulate the other stages with the same riders. Label the result as a team campaign and credit personal rides only for the stages actually ridden.
- Use one season team table. Award existing UCR points to each team's best scorer for each scoring opportunity, including final GC once. This keeps small squads competitive. Sum results within this season. Use the existing simulation as a pure scoring function, with a fixed seed per stage. Exclude background parallel results from this table. Never create activities, training load or personal records for simulated days. A practice replay cannot overwrite a scored finish.
- First test a short spring calendar with two overlapping events. Check all team entries, unique riders, one result per stage, repeatable offline resume, then the switch between a teammate and the player in a stage race. Add the full calendar once these pass.

**Status** · The race routes, duration choices and team coverage for playable starts are implemented. The season card, automatic delegation, handoffs and season scoring are proposed.
