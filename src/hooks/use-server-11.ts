import { useEffect, useState } from 'react';

import { server11 } from '@/api/app-config';
import { FEATURES } from '@/config/features';

/** ¿El servidor ya tiene lo del contrato 1.1.0 (precios, posición, foto, IA)? `undefined`: averiguando. `null`: no se pudo saber. */
export function useServer11(): boolean | null | undefined {
  const [on, setOn] = useState<boolean | null | undefined>(FEATURES.serverData ? undefined : false);
  useEffect(() => {
    if (!FEATURES.serverData) return;
    let alive = true;
    void server11().then((v) => alive && setOn(v));
    return () => {
      alive = false;
    };
  }, []);
  return on;
}
