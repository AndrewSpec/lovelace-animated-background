# Notice

Animated Background Extended uses the animated_background configuration format
introduced by [Villhellm](https://github.com/Villhellm/lovelace-animated-background)
and continued by [rbogdanov](https://github.com/rbogdanov/lovelace-animated-background)
and imonlinux. We thank them for the original idea and configuration design.

The current source uses a scene resolver, a Home Assistant adapter and a
per-dashboard rendering session. The project's code is offered under the
MIT license in LICENSE. This does not relicense historical releases through
v1.6.0. The v1.6.0 notice incorrectly described that release as independent:
its integration layer still followed the earlier unlicensed implementation.

The vendored Cielo Weather Card (background-only, version 0.1.4) is MIT
licensed by Fabio Scarparo. Its license and notice are kept in
`vendor/cielo/LICENSE` and `vendor/cielo/NOTICE.md`.

The example background videos are hosted by the flixel CDN. They are not part
of this repository and are downloaded at runtime by the user. Their rights
belong to their respective authors.
