# Notice

Animated Background Extended is an independent implementation for Home
Assistant. Starting with version 1.6.0, the plugin source and the distributed
`dist/animated-background.js` contain no code from
[Villhellm/lovelace-animated-background](https://github.com/Villhellm/lovelace-animated-background)
or its continuation
[rbogdanov/lovelace-animated-background](https://github.com/rbogdanov/lovelace-animated-background).

The original idea and the familiar `animated_background:` configuration keys
come from those projects. Credit for the original work belongs to Villhellm
and to the maintainers of the continuation, rbogdanov and imonlinux.
Compatibility with that configuration format is intentional; no upstream code
is included.

Releases and commits before 1.6.0 were created as a fork and did use code from
those unlicensed repositories. They remain in git history for transparency,
but they are not part of version 1.6.0 and are not relicensed by this
repository's MIT `LICENSE`.

The vendored Cielo Weather Card (background-only, version 0.1.4) is MIT
licensed by Fabio Scarparo. Its license and notice are kept in
`vendor/cielo/LICENSE` and `vendor/cielo/NOTICE.md`.

The example background videos are hosted by the flixel CDN. They are not part
of this repository and are downloaded at runtime by the user. Their rights
belong to their respective authors.
