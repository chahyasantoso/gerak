# Shared brief (the library line is the only difference; <ARM> is the arm folder)

Work only inside this folder: <ARM>
Use absolute paths, or `cd` into it at the start of every shell command. Do not read or search anything outside this folder; its own `node_modules` is fine. <LIBRARY LINE>

Brief: build a short title reel in this folder and render it to frames.
- A 640 by 360 page. The word "gerak": its five letters drop in one after another, 90 ms apart, each landing with a small settle. Then a line draws in under the word from left to right. Then a dot slides in to the right end of the line and hops once.
- The piece lasts 3 seconds from when the page loads.
- Render it to PNG frames at 30 fps, from 0 ms to 3000 ms (91 frames), into `frames/` as `frame-00000.png` and on, by running one command in this folder that you write and name in your report. Rendering twice must give the same bytes for every frame.

Test hooks, which a script uses to check the page:
- Each letter is one DOM element with `data-part="letter-N"`, N from 0 to 4 in reading order. The line has `data-part="bar"` and the dot `data-part="dot"`.

It must run in a browser through a dev server (`npx vite` here). Check your work with the tools this folder gives you, including a run in a real browser (`playwright-core` is installed and can launch Chromium). Stop any server you start.
Write and edit files with your file tool (Write, Edit), not a shell heredoc.

You are done when the frames render twice with the same bytes. Finish with a short report: the files you wrote, the render command, how you checked them, and anything you could not get working.

# Library lines

gerak arms: Read the folder's `AGENTS.md` first. It describes the motion library installed here (gerak), and you must use that library for the motion.

plain arm: Use plain HTML, CSS and JavaScript for the page, with no animation or UI libraries.
