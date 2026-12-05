/// Platform services that only exist on desktop: native notifications and
/// system idle time. The web build gets no-op stubs.
library;

export 'desktop_services_web.dart'
    if (dart.library.io) 'desktop_services_io.dart';
