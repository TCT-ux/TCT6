# tct6 gallery setup and GitHub Pages

## Before publishing

1. Review `supabase-setup.sql` in the Supabase SQL Editor. It creates the `gallery_items` table, enables row-level security, permits public reads and uploads for this gallery, and sets the `gallery` bucket public with a 5 MiB limit and allowed image types. Run it only if you want anyone with the site link to view and add gallery entries. It does not use a service-role or secret key.
2. Check that the table is named `gallery_items` and the storage bucket is named `gallery`.

Public uploads mean visitors can add content without signing in. The site has no review queue or delete controls. Share only images you have permission to publish, and consider adding sign-in or moderation before using this with a wider audience.

## Publish with GitHub Pages

1. Create or open the GitHub repository for the site.
2. Upload `index.html`, `supabase-setup.sql`, `DEPLOY-GITHUB-PAGES.md`, `README.md`, `LICENSE`, and the complete `haramblur/` directory to the repository's publishing source. Keep `index.html` and `haramblur/` together in the repository root. The detector needs the bundled `human.js` file and `nsfwjs/` model folder.
3. In the repository, open **Settings → Pages**. Under **Build and deployment**, select **Deploy from a branch**, then choose the branch (usually `main`) and `/ (root)`. Save.
4. When the Pages deployment finishes, open the site address shown in **Settings → Pages**. The gallery will load once the Supabase database and storage setup is complete.

## Update the site later

Edit the site files, commit the changes to the publishing branch, and push them to GitHub. Keep the source available in the public repository to comply with the AGPL-3.0 license. GitHub Pages will publish the updated version after its deployment finishes.

The page scans and re-encodes each selected image in the visitor's browser at upload time. It blurs NSFW-classified images and detected adult women's faces. Stored gallery images display without another scan. Only processed JPEG files are sent by the page. The existing public Storage policy still allows direct anonymous API uploads that bypass the page; use authenticated writes or a trusted backend if you need to prevent that bypass.

## If setup is incomplete

The page shows **Setup required** if Supabase is not configured. If Supabase is connected but the table or bucket policies are missing, the status area will show the Supabase error so you can finish the setup.
