import { parseBackendConfig } from '../env';

// Valores ficticios con el formato de AWS (no son recursos reales).
const VALID = {
  backend: 'aws',
  apiBaseUrl: 'https://api.example.test/v1/',
  region: 'us-east-2',
  userPoolId: 'us-east-2_AbCdEf123',
  caregiverClientId: 'a1b2c3d4e5f6g7h8i9j0k1l2m3',
  elderClientId: 'z1b2c3d4e5f6g7h8i9j0k1l2m3',
};

describe('configuración del servidor por entorno', () => {
  it('sin variable o con "local" usa el servidor local sin problemas', () => {
    expect(parseBackendConfig({})).toEqual({ backend: 'local', stage: null, aws: null, problems: [] });
    expect(parseBackendConfig({ backend: ' local ' })).toEqual({ backend: 'local', stage: null, aws: null, problems: [] });
  });

  it('un valor desconocido vuelve a local y lo avisa', () => {
    expect(parseBackendConfig({ backend: 'otro' })).toEqual({ backend: 'local', stage: null, aws: null, problems: ['EXPO_PUBLIC_BACKEND'] });
  });

  it('con aws y todo válido devuelve la configuración y quita la barra final de la URL', () => {
    expect(parseBackendConfig(VALID)).toEqual({
      backend: 'aws',
      stage: null,
      aws: { region: 'us-east-2', apiBaseUrl: 'https://api.example.test/v1', userPoolId: 'us-east-2_AbCdEf123', clientIds: { caregiver: 'a1b2c3d4e5f6g7h8i9j0k1l2m3', elder: 'z1b2c3d4e5f6g7h8i9j0k1l2m3' } },
      problems: [],
    });
  });

  it('con aws y sin datos no se cae: aws queda vacío y lista lo que falta', () => {
    expect(parseBackendConfig({ backend: 'aws' })).toEqual({
      backend: 'aws',
      stage: null,
      aws: null,
      problems: ['EXPO_PUBLIC_AWS_REGION', 'EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_COGNITO_USER_POOL_ID', 'EXPO_PUBLIC_COGNITO_CAREGIVER_CLIENT_ID', 'EXPO_PUBLIC_COGNITO_ELDER_CLIENT_ID'],
    });
  });

  it('rechaza una URL que no sea https', () => {
    expect(parseBackendConfig({ ...VALID, apiBaseUrl: 'http://api.example.test' }).problems).toEqual(['EXPO_PUBLIC_API_URL']);
  });

  it('rechaza un pool de otra región que la configurada', () => {
    expect(parseBackendConfig({ ...VALID, userPoolId: 'us-east-1_AbCdEf123' }).problems).toEqual(['EXPO_PUBLIC_COGNITO_USER_POOL_ID']);
  });

  it('rechaza un id de cliente con caracteres inválidos', () => {
    expect(parseBackendConfig({ ...VALID, caregiverClientId: 'secreto con espacios' }).problems).toEqual(['EXPO_PUBLIC_COGNITO_CAREGIVER_CLIENT_ID']);
  });

  it('rechaza el mismo cliente para los dos roles', () => {
    expect(parseBackendConfig({ ...VALID, elderClientId: VALID.caregiverClientId }).problems).toEqual(['EXPO_PUBLIC_COGNITO_ELDER_CLIENT_ID']);
  });

  it('los problemas nunca incluyen los valores, solo el nombre de la variable', () => {
    const r = parseBackendConfig({ ...VALID, elderClientId: 'valor-que-no-debe-salir' });
    expect(JSON.stringify(r.problems)).not.toContain('valor-que-no-debe-salir');
  });

  it('ambiente dev o prod, como en buddy-backend/config/app; otro valor es un problema', () => {
    expect(parseBackendConfig({ ...VALID, stage: 'prod' }).stage).toBe('prod');
    expect(parseBackendConfig({ ...VALID, stage: 'dev' }).problems).toEqual([]);
    expect(parseBackendConfig({ ...VALID, stage: 'produccion' })).toMatchObject({ stage: null, aws: null, problems: ['EXPO_PUBLIC_STAGE'] });
  });
});
