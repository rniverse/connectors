// test/shared/setting.test.ts

import { describe, expect, spyOn, test } from 'bun:test';
import { log } from '@rniverse/utils/logger';
import { LinkError } from '@shared/errors';
import { appName, setting } from '@shared/setting';

function withEnv(name: string, value: string | undefined, fn: () => void) {
	const saved = process.env[name];
	if (value === undefined) delete process.env[name];
	else process.env[name] = value;
	try {
		fn();
	} finally {
		if (saved === undefined) delete process.env[name];
		else process.env[name] = saved;
	}
}

describe('setting', () => {
	test('explicit option wins, then env var, then default', () => {
		withEnv('X_TEST_SETTING', '7', () => {
			expect(
				setting({ value: 3, env: 'X_TEST_SETTING', min: 0, fallback: 1 }),
			).toBe(3);
			expect(
				setting({
					value: undefined,
					env: 'X_TEST_SETTING',
					min: 0,
					fallback: 1,
				}),
			).toBe(7);
		});
		withEnv('X_TEST_SETTING', undefined, () => {
			expect(
				setting({
					value: undefined,
					env: 'X_TEST_SETTING',
					min: 0,
					fallback: 1,
				}),
			).toBe(1);
		});
	});
});

describe('setting bounds', () => {
	test('an explicit value below min is clamped, like the env value', () => {
		withEnv('X_TEST_SETTING', '-5', () => {
			expect(
				setting({ value: -1, env: 'X_TEST_SETTING', min: 0, fallback: 1 }),
			).toBe(0);
			expect(
				setting({
					value: undefined,
					env: 'X_TEST_SETTING',
					min: 0,
					fallback: 1,
				}),
			).toBe(0);
		});
	});

	test('NaN falls back to the default', () => {
		expect(
			setting({ value: Number.NaN, env: 'X_UNSET', min: 0, fallback: 4 }),
		).toBe(4);
	});

	const base = { env: 'X_TEST_SETTING', min: 0, fallback: 2_000 };

	test('an explicit number is used as given — no parseInt round trip', () => {
		withEnv('X_TEST_SETTING', undefined, () => {
			expect(setting({ ...base, value: 1e21 })).toBe(1e21);
			expect(setting({ ...base, value: 2.9 })).toBe(2.9);
			expect(setting({ ...base, value: 2.9, integer: true })).toBe(2);
		});
	});

	test('Infinity is kept where it means no limit, else clamped to max', () => {
		const inf = Number.POSITIVE_INFINITY;
		expect(setting({ ...base, value: inf, max: 10, infinite: true })).toBe(inf);
		expect(setting({ ...base, value: inf, max: 10 })).toBe(10);
		withEnv('X_TEST_SETTING', 'Infinity', () => {
			expect(setting({ ...base, value: undefined, infinite: true })).toBe(inf);
		});
	});

	test('a value above max is clamped to it, from either source', () => {
		expect(setting({ ...base, value: 3e9, max: 2_147_483_647 })).toBe(
			2_147_483_647,
		);
		withEnv('X_TEST_SETTING', '3000000000', () => {
			expect(setting({ ...base, value: undefined, max: 2_147_483_647 })).toBe(
				2_147_483_647,
			);
		});
	});

	test('an env value that is not a plain number is ignored, with a warning', () => {
		const warn = spyOn(log, 'warn').mockImplementation(() => {});
		try {
			withEnv('X_TEST_SETTING', '30s', () => {
				expect(setting({ ...base, value: undefined })).toBe(2_000);
			});
			expect(warn).toHaveBeenCalledTimes(1);
			withEnv('X_TEST_SETTING', '1e4', () => {
				expect(setting({ ...base, value: undefined })).toBe(10_000);
			});
			withEnv('X_TEST_SETTING', ' ', () => {
				expect(setting({ ...base, value: undefined })).toBe(2_000);
			});
		} finally {
			warn.mockRestore();
		}
	});
});

describe('setting — values that are not numbers', () => {
	const base = { env: 'X_TEST_SETTING', min: 0, fallback: 2_000 };

	test('an explicit null, boolean or object falls back to the default, with a warning', () => {
		const warn = spyOn(log, 'warn').mockImplementation(() => {});
		try {
			withEnv('X_TEST_SETTING', '7', () => {
				for (const value of [null, true, {}]) {
					expect(setting({ ...base, value })).toBe(2_000);
				}
			});
			expect(warn).toHaveBeenCalledTimes(3);
		} finally {
			warn.mockRestore();
		}
	});

	test('an explicit string is read like an env value: a plain number, or the default', () => {
		const warn = spyOn(log, 'warn').mockImplementation(() => {});
		try {
			withEnv('X_TEST_SETTING', undefined, () => {
				expect(setting({ ...base, value: '5000' })).toBe(5_000);
				expect(setting({ ...base, value: ' 1e4 ' })).toBe(10_000);
				// Never a string: `Date.now() + '30000'` concatenates.
				expect(
					typeof setting({ ...base, value: '30000', infinite: true }),
				).toBe('number');
				expect(setting({ ...base, value: '30s' })).toBe(2_000);
				expect(setting({ ...base, value: '' })).toBe(2_000);
			});
			expect(warn).toHaveBeenCalledTimes(2);
		} finally {
			warn.mockRestore();
		}
	});
});

describe('setting — whole numbers', () => {
	const base = {
		env: 'X_TEST_SETTING',
		min: 0,
		fallback: 2_000,
		integer: true,
	};

	test('a value between 0 and 1 falls back instead of rounding to 0 (off / no limit)', () => {
		const warn = spyOn(log, 'warn').mockImplementation(() => {});
		try {
			expect(setting({ ...base, value: 0.4 })).toBe(2_000);
			withEnv('X_TEST_SETTING', '0.5', () => {
				expect(setting({ ...base, value: undefined })).toBe(2_000);
			});
			expect(warn).toHaveBeenCalledTimes(2);
			expect(setting({ ...base, value: 0 })).toBe(0);
			expect(setting({ ...base, value: 1.5 })).toBe(1);
			expect(
				setting({ ...base, value: Number.POSITIVE_INFINITY, infinite: true }),
			).toBe(Number.POSITIVE_INFINITY);
		} finally {
			warn.mockRestore();
		}
	});
});

describe('appName', () => {
	test('config wins, then INSTANCE_NAME', () => {
		withEnv('INSTANCE_NAME', 'from-env', () => {
			expect(appName({ value: 'from-config', connector: 'pg' })).toBe(
				'from-config',
			);
			expect(appName({ value: undefined, connector: 'pg' })).toBe('from-env');
		});
	});

	test('neither set → MISSING_APP_NAME, no default', () => {
		withEnv('INSTANCE_NAME', undefined, () => {
			let error: LinkError | undefined;
			try {
				appName({ value: undefined, connector: 'pg' });
			} catch (e) {
				error = e as LinkError;
			}
			expect(error).toBeInstanceOf(LinkError);
			expect(error?.code).toBe('MISSING_APP_NAME');
		});
	});
});
