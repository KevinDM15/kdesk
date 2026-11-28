# README header

The animation at the top of the kdesk README, made with [Remotion](https://www.remotion.dev).
Everything it shows is made up: accounts, spaces and files.

```sh
pnpm install
pnpm run studio   # preview and edit in the browser
pnpm run render   # writes ../header.gif (needs ffmpeg)
```

It draws this setup as it is: `scripts/assets.sh` copies the Caskaydia Mono Nerd Font, the
wallpaper and the mods' icons from the installed setup into `public/` (not committed), so
render it on a machine where kdesk installed the setup.

Remotion has its own license: free for individuals and small teams, see
https://www.remotion.dev/license.
