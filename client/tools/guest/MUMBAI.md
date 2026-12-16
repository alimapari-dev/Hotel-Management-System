# Grand Hyatt Mumbai arrival

Run `npm run dev:arrival` from the repository root with local MongoDB running. [HANDOFF.md](../../../HANDOFF.md) includes the three demo logins and verification notes. [Research](../../../MUMBAI-RESEARCH.md) separates documented features from the proposed geometry. [Arrival art](ARRIVAL-ART.md) records the environment assets.

The live guest route is `/guest`. Its geometry, camera and interaction logic live in [guest/arrival](../../src/components/guest/arrival). Previous Mumbai and Riviera preview assets are retired.

Run `npm --prefix client run test:arrival` against the running local preview using Chrome. It sends wheel and touch events to the centre of the scene, checks that login extends the route without moving through the door, and tests scrolling back from the room. Directly writing scroll positions bypasses the browser hit testing this regression test is designed to cover.
