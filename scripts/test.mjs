// Запуск тестов в одном процессе: `node --test` порождает дочерние процессы,
// а в песочнице это упирается в EPERM. node:test умеет работать и так.
import '../test/model.test.mjs';
import '../test/state.test.mjs';
import '../test/render.test.mjs';
import '../test/forms.test.mjs';
import '../test/combo.test.mjs';
import '../test/health.test.mjs';
import '../test/markup.test.mjs';
import '../test/users.test.mjs';
import '../test/access.test.mjs';
import '../test/snapshot.test.mjs';
import '../test/install.test.mjs';
import '../test/link-hint.test.mjs';
import '../test/table.test.mjs';
import '../test/chart.test.mjs';
import '../test/spoiler.test.mjs';
import '../test/logo.test.mjs';
import '../test/nesting.test.mjs';
import '../test/mediaproxy.test.mjs';
import '../test/index.test.mjs';
import '../test/help.test.mjs';
import '../test/design.test.mjs';
import '../test/chartops.test.mjs';
