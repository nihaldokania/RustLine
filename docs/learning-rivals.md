# Rivals that learn to drive

The goal is to replace the hand-written rivals with small neural networks trained by racing, and let players race any generation, from hopeless to fast.

## Plan

- [x] Split the simulator from the graphics, with tests that prove the driving did not change
- [ ] Make driving harder: tight corners, limited grip, real braking, random roads
- [ ] Learn to drive alone, using evolution
- [ ] Learn to race: overtaking, slipstream and contact
- [ ] Put the learned drivers in the game, with a "watch them learn" mode
- [ ] Train again with PPO in PyTorch and compare the two methods

## Why the driving has to get harder first

A driver that holds the throttle, steers to the middle and never brakes gets round today's road without touching a wall. With nothing to get wrong, there is nothing to learn.

## Scores to beat

From `npm run bench`, 200 races each:

| Driver | Against | Wins |
|---|---|---|
| Lane keeper | Easy rivals | 100% |
| Lane keeper | Normal rivals | 6% |
| Lane keeper | Hard rivals | 0% |

These will change when the road and handling do.

## Done means

- **Alone:** it finishes roads it has never seen
- **Racing:** it beats the hand-written rivals in more than half of 200 races on unseen roads

## Risks

- **It memorises one road.** Train on random roads, test on others
- **It finds loopholes,** such as ramming. Expect to change the scoring several times
- **It is fast but dull to race.** Keep the hand-written rivals as a backup
