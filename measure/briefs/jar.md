# Shared brief (the library line is the only difference; <ARM> is the arm folder)

Work only inside this folder: <ARM>
Use absolute paths, or `cd` into it at the start of every shell command. Do not read or search anything outside this folder; its own `node_modules` is fine. <LIBRARY LINE>

Brief: build a one-page cookie jar in this folder.
- A jar of up to six cookies with Add (a random flavour), Remove (the newest) and Seal buttons.
- An added cookie arcs into its slot, and the others shift to close a gap when one leaves.
- A removed cookie flies out with a crumb burst.
- The lid springs shut and open, and nothing can be added while it is sealed.
- Clicks can overlap: three adds, or an add and a remove, within 200 ms must keep every motion continuous, turning from where each cookie is, with no jump and no cookie in the wrong slot.

Test hooks, which a script uses to check the page:
- The three buttons are `<button id="add">`, `<button id="remove">` and `<button id="seal">`. Seal toggles the lid.
- Each cookie is one DOM element (not drawn on a canvas) with `data-cookie="N"`: 1 for the first cookie added, 2 for the next, never reused. No other element has this attribute.
- A cookie keeps the attribute while it is on screen, including its flight out. From the click that removes it, it also has the attribute `data-leaving`. When its flight ends, take it out of the DOM or hide it.

It must run in a browser through a dev server (`npx vite` here). Check your work with the tools this folder gives you, including a run in a real browser (`playwright-core` is installed and can launch Chromium). Stop any server you start.
Write and edit files with your file tool (Write, Edit), not a shell heredoc.

You are done when the page works. Finish with a short report: the files you wrote, the page's URL path on the dev server, how you checked them, and anything you could not get working.

# Library lines

gerak arms: Read the folder's `AGENTS.md` first. It describes the motion library installed here (gerak), and you must use that library for the motion.

plain arm: Use plain HTML, CSS and JavaScript for the page, with no animation or UI libraries.
