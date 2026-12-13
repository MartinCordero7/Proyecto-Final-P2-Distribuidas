import { expect, it, vi } from 'vitest';
import { readApiResponse } from '../src/api-response';

const noSession = async () => {};

it('EXC-CP17 presenta 503 de forma comprensible aunque la respuesta no tenga JSON', async () => {
  await expect(readApiResponse(new Response('offline', { status: 503 }), noSession)).rejects.toMatchObject({
    status: 503, code: 'DEPENDENCY_UNAVAILABLE',
    message: 'El servicio no está disponible temporalmente. Vuelve a intentarlo.',
  });
});

it('EXC-CP17 diferencia éxito vacío, éxito con datos y formato inesperado', async () => {
  await expect(readApiResponse(new Response(null, { status: 204 }), noSession)).resolves.toBeUndefined();
  await expect(readApiResponse(Response.json({ data: [] }), noSession)).resolves.toEqual([]);
  for (const response of [new Response('<html>error</html>'), Response.json({ otro: [] }), Response.json(null)]) {
    await expect(readApiResponse(response, noSession)).rejects.toMatchObject({
      message: 'El servicio devolvió una respuesta inesperada. Vuelve a intentarlo.',
    });
  }
});

it('EXC-CP17 conserva HTTP 401 aunque falle la limpieza de sesión', async () => {
  const signOut = vi.fn(async () => { throw new Error('detalle interno del proveedor'); });
  const unauthorized = Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Inicia sesión para continuar.' } }, { status: 401 });
  await expect(readApiResponse(unauthorized, signOut)).rejects.toMatchObject({
    status: 401, code: 'UNAUTHENTICATED', message: 'Inicia sesión para continuar.',
  });
  expect(signOut).toHaveBeenCalledTimes(1);
});

it('EXC-CP17 preserva mensajes de validación y conflicto y evita textos internos en HTTP 500', async () => {
  const invalid = Response.json({
    error: { code: 'INVALID_INPUT', message: 'Revisa los campos enviados.', fields: [{ field: 'title', message: 'Escribe un título.' }] },
  }, { status: 400 });
  await expect(readApiResponse(invalid, noSession)).rejects.toMatchObject({ status: 400, message: 'Escribe un título.' });
  const conflict = Response.json({
    error: { code: 'TASK_VERSION_CONFLICT', message: 'Carga la versión actual.' },
  }, { status: 409 });
  await expect(readApiResponse(conflict, noSession)).rejects.toMatchObject({ status: 409, code: 'TASK_VERSION_CONFLICT' });
  await expect(readApiResponse(Response.json({ error: { message: 'Detalle SQL privado' } }, { status: 500 }), noSession))
    .rejects.toMatchObject({ status: 500, message: 'No se pudo completar la operación. Vuelve a intentarlo.' });
});
