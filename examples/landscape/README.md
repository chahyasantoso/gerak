# Shanshui Sunset & Pelican on a Bicycle

A procedural Japanese/Chinese-themed landscape built with `gerak`:

- **Seamless 12-second loop (`LOOP_MS = 12000`):** all oscillations use periods that divide `12000 ms`, and the pelican, clouds, birds, and sakura petals wrap over integer cycles.
- **Pond water-ring trail:** clicking or dragging on the lake spawns `.water-ring` ellipses driven by `ringEl.remove(waterRing, ...)`, which expand, fade, and detach automatically.
- **Sky wind gust & pelican wheelie:** clicking above the lake triggers a `gust` (`add` lane) impulse on the bamboo, paper lanterns, birds, and bicycle.

## Note on `kick` vs `impulse` for rapid clicks

`gerak/moves`'s `kick` sets its return target (`home`) to `start.pose` when the run starts. If a user clicks repeatedly before the previous bounce settles, each new `kick` locks in the mid-bounce `start.pose` as the new `home`—causing the pelican to ratchet upward into the sky and the bamboo to stay slanted right.

To avoid this, `main.js` uses a small `impulse` move (built from `spring` and `springMemory` in `gerak/moves`) on the `gust` (`add`) lane, which adds velocity to `start.speed` while **always** springing back to `0`.
