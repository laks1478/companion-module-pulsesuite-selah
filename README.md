# companion-module-pulsesuite-selah

Bitfocus Companion module for [Selah](https://license.pulseguard.uk/selah), the church presentation app by PulseSuite.

It controls slides, songs, the service, the stage screen, alerts, sound and video, and shows titles and words on the buttons in English, Sinhala and Tamil. See [HELP.md](./companion/HELP.md) for how to connect.

## Working on it

```
yarn install
yarn package
```

`yarn package` makes the `.tgz` that Companion imports under **Modules**. `src/logic.js` answers questions about Selah's state and has no Companion code in it; `src/client.js` is the link to Selah; `src/text.js` draws words, because Companion has no Sinhala font.

The tests in `test` run against Selah's own server, which is not in this repository, and are skipped without it.

## Licences

MIT, see [LICENSE](./LICENSE). The fonts in `fonts` are Noto Sans, Noto Sans Sinhala and Noto Sans Tamil, cut down to the letters needed, under the SIL Open Font License ([fonts/OFL.txt](./fonts/OFL.txt)).
