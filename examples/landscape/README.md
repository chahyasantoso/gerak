# Shanshui Sunset & Pelican on a Bicycle

A procedural Japanese/Chinese-themed landscape built with `gerak`:

- **Seamless 12-second loop (`LOOP_MS = 12000`):** all oscillations use periods that divide `12000 ms`, and the pelican, clouds, birds, and sakura petals wrap over integer cycles.
- **Pond water-ring trail:** clicking or dragging on the lake spawns `.water-ring` ellipses driven by `ringEl.remove(waterRing, ...)`, which expand, fade, and detach automatically.
- **Sky wind gust & pelican wheelie:** clicking above the lake triggers a `kick` on a `gust` (`add`) lane on the bamboo, paper lanterns, birds, and bicycle. On an `add` lane a `kick` always springs back to the lane's neutral, so rapid clicks stack their speed and still settle level.
