import './register-types.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { describeError, isUnreadableFileError } = await import('../lib/pdf/runtime.ts');

const notFound = (message) =>
  Object.assign(new Error(message), { name: 'NotFoundError' });

test('a source file that disappeared is recognised in WebKit, Chromium and worker forms', () => {
  assert.ok(isUnreadableFileError(notFound('The object can not be found here.')));
  assert.ok(isUnreadableFileError(new Error('NotFoundError: The object can not be found here.')));
  assert.ok(
    isUnreadableFileError(
      new Error('A requested file or directory could not be found at the time an operation was processed.'),
    ),
  );
  assert.ok(isUnreadableFileError(Object.assign(new Error('x'), { name: 'NotReadableError' })));
  assert.ok(!isUnreadableFileError(new Error('Nenhuma página para exportar.')));
});

test('errors become actionable sentences without the "Error:" prefix', () => {
  assert.match(
    describeError(notFound('The object can not be found here.'), 'Falhou.'),
    /movido, renomeado ou alterado/,
  );
  assert.equal(describeError(new Error('Selecione um grupo.'), 'Falhou.'), 'Selecione um grupo.');
  assert.equal(describeError('Error: algo', 'Falhou.'), 'algo');
  assert.equal(describeError(undefined, 'Falhou.'), 'Falhou.');
  assert.equal(describeError(new Error('Operação encerrada.'), 'Falhou.'), 'Operação cancelada.');
});
