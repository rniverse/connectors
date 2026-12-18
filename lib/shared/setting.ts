// lib/shared/setting.ts

import { environment } from '@rniverse/utils/env';
import { log } from '@rniverse/utils/logger';
import { LinkError } from './errors';

/**
 * A numeric setting: the explicit option, else its env var, else the default.
 *
 * - An explicit number is used as given (fractions included), clamped to
 *   `[min, max]`: `pool.max: -1` in code becomes `min` exactly as `-1` in the
 *   env would.
 * - An env value must be a plain number (`2000`, `1e4`, `Infinity`); anything
 *   else (`30s`, `abc`) is ignored with a warning and the default applies.
 * - `NaN` falls back to the default, with a warning.
 * - `Infinity` is kept only where the consumer reads it as "no limit"
 *   (`infinite: true`); otherwise it is clamped to `max`.
 * - `max` defaults to unbounded. Past it a value is clamped, with a warning —
 *   a timer over `MAX_TIMER_MS` would otherwise fail every time it runs.
 */
export function setting(options: {
	value: number | undefined;
	env: string;
	min: number;
	max?: number;
	/** `Infinity` is a valid value (no limit) and is not clamped to `max`. */
	infinite?: boolean;
	/** Round down (for counts). */
	integer?: boolean;
	fallback: number;
}): number {
	const { env, min, fallback, infinite = false, integer = false } = options;
	const max = options.max ?? Number.POSITIVE_INFINITY;
	const source = options.value !== undefined ? 'option' : `env ${env}`;
	let resolved: number;
	if (options.value !== undefined) {
		resolved = options.value;
	} else {
		const raw = environment.get(env)?.trim();
		if (raw === undefined || raw === '') return fallback;
		resolved = Number(raw);
		if (Number.isNaN(resolved)) {
			log.warn(`setting ${env}: '${raw}' is not a number — using ${fallback}`);
			return fallback;
		}
	}
	if (Number.isNaN(resolved)) {
		log.warn(`setting ${env}: ${source} is NaN — using ${fallback}`);
		return fallback;
	}
	if (resolved === Number.POSITIVE_INFINITY && infinite) return resolved;
	if (integer && Number.isFinite(resolved)) resolved = Math.floor(resolved);
	if (resolved < min) return min;
	if (resolved > max) {
		log.warn(
			`setting ${env}: ${source} ${resolved} is above ${max} — using ${max}`,
		);
		return max;
	}
	return resolved;
}

/**
 * The identity a connector shows the server: `appName`, else `INSTANCE_NAME`.
 * There is no default — a connector without one throws `MISSING_APP_NAME`.
 */
export function appName(options: {
	value: string | undefined;
	connector: string;
}): string {
	const resolved = options.value ?? environment.get('INSTANCE_NAME');
	if (!resolved) {
		throw new LinkError({
			code: 'MISSING_APP_NAME',
			link: options.connector,
			connector: options.connector,
			message: `${options.connector}: set config.appName or the INSTANCE_NAME env var`,
		});
	}
	return resolved;
}
