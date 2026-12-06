import type { UnitWithValue } from 'src/types/date-time';
import type { SafeFormat } from 'src/types/format-tokens';
import { addDate } from 'src/utils/calculation';
import { formatDate } from 'src/utils/format';
import { definePrototypeMethod } from 'toolbox-x';

declare global {
	interface Date {
		/**
		 * * Method to add units to the current date instance.
		 *
		 * @param units Units to add to the current date instance.
		 * @returns A new instance of Date object with the added units.
		 *
		 * @throws - {@link TypeError} If the provided date is invalid or units/values are invalid.
		 *
		 * @remarks
		 * - This method creates a {@link Date new Date} object and does not modify the original {@link Date} object if provided one.
		 *
		 * @example
		 * ```ts
		 * const date = new Date();
		 * const newDate = date.add({ day: 9 });
		 * console.log(newDate); // new Date with 9 days added to the original date
		 * ```
		 */
		add(units: UnitWithValue): Date;

		/**
		 * * Formats the date according to the specified format.
		 *
		 * @param format The format string to use for formatting.
		 * @param useUTC Whether to use UTC time for formatting.
		 * @returns The formatted date string.
		 *
		 * @remarks
		 * - The default format is `'dd, mmm DD, YYYY HH:mm:ss'` (e.g., `'Sun, Apr 06, 2025 16:11:55'`).
		 * - By default, local time is used; set `useUTC` to `true` to format in UTC.
		 * - The format string supports various tokens for date and time components, as well as literal text enclosed in square brackets.
		 * - See {@link https://chronos-date.vercel.app/docs/chronos/format#format-tokens format tokens} for details on supported tokens.
		 *
		 * @example
		 * const date = new Date();
		 * const formattedDate = date.format('yyyy-MM-dd HH:mm:ss', true);
		 * console.log(formattedDate); // e.g., "2024-06-15 12:34:56"
		 */
		format(format?: SafeFormat, useUTC?: boolean): string;
	}
}

definePrototypeMethod(Date.prototype, 'add', function (this: Date, units: UnitWithValue) {
	return addDate(this, units);
});

definePrototypeMethod(
	Date.prototype,
	'format',
	function (this: Date, format?: SafeFormat, useUTC?: boolean) {
		return formatDate({ date: this, format, useUTC });
	}
);
