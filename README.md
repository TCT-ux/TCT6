# TCT6 gallery with HaramBlur scanning

This version of the TCT6 gallery scans each newly selected image once, at upload time, in the browser. It uploads a newly encoded JPEG made from a canvas, never the selected `File`. An NSFW-classified image is blurred across the full frame; detected adult women's faces are blurred in their surrounding regions. Men and faces the model does not classify as adult women are left unchanged. If scanning cannot initialize or return a result, upload stops. Opening or refreshing the gallery does not run the scanner; stored images display as stored.

Processing stays on the visitor's device. The page downloads model files for HaramBlur's Human face detector from jsDelivr, but it does not send image pixels to the model host. Canvas re-encoding also drops original metadata. Animated GIF is intentionally not accepted because a single-frame scan cannot inspect every frame.

## Deploy

Keep `index.html`, `supabase-setup.sql`, `DEPLOY-GITHUB-PAGES.md`, and the `haramblur/` directory together at the root of the GitHub Pages site. The local `human.js` bundle and NSFW model are included. Face model weights are fetched from the version-pinned Human model package in `haramblur/detector.js`.

The gallery bucket remains public, so the images it accepts can be viewed by anyone. The page's upload flow only sends the processed JPEG. Supabase's existing anonymous Storage policy does not inspect image contents, so someone who bypasses this page and calls the public Storage API directly could still upload an unprocessed image. Preventing that requires changing the public write policy or routing uploads through a trusted server; this static-page change cannot enforce that server-side rule.

## Licensing

The HaramBlur detector adapter and NSFW model assets are derived from [alganzory/HaramBlur](https://github.com/alganzory/HaramBlur), licensed under AGPL-3.0. The bundled Human library retains its MIT notice. The Human bundle also includes TensorFlow.js components, licensed under Apache-2.0. License notices are in `haramblur/`. This combined project is distributed under AGPL-3.0; see `LICENSE`.

## Local upload-flow check

Run `node --test tests/upload-flow.test.mjs` from the project root. The tests use a mock storage function and never contact Supabase.
