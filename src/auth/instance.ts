/** La sesión de esta app. Aparte de `index.ts` para que `src/api` la use sin importar en círculo. */
import { BACKEND_CONFIG } from '@/config/env';

import { secureKeys } from './secure-store';
import { createAuthService } from './service';

export const authService = createAuthService({ config: BACKEND_CONFIG.aws, keys: secureKeys });
