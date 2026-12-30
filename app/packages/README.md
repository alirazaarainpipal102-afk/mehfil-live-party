`plugin_platform_interface` is version 2.1.8 from pub.dev with one change: `MockPlatformInterfaceMixin` is accepted in release builds.
The preview app is a release build whose in-memory sample data (`fake_cloud_firestore`) uses it; with the original, the app stopped on its splash screen.
Remove this copy together with the preview.
