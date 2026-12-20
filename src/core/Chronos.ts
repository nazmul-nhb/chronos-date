import { DATE_UNIT_SETTERS, DAYS, INTERNALS, MONTHS, MS_PER_DAY } from 'src/constants/basic';
import { isDateString, isLeapYear } from 'src/guards';
import type {
	$DateUnit,
	$NativeTzNameOrId,
	$TimeZoneIdentifier,
	$UTCOffset,
	ChronosInput,
	ChronosInternals,
	ChronosMethods,
	ChronosObject,
	ChronosPlugin,
	ChronosProperties,
	ChronosTimeZone,
	ChronosWithOptions,
	DateRangeOptions,
	DateRangeResult,
	DateTimeFormatOptions,
	FormatOptions,
	ISODateFormat,
	ISODateTimeString,
	LocalesArguments,
	Milliseconds,
	MonthName,
	Quarter,
	RelativeRangeOptions,
	SafeFormat,
	SerializableChronos,
	Space,
	TimeOnlyFormat,
	TimeUnit,
	TimeUnitValue,
	TimeZone,
	TimeZoneId,
	TimeZoneIdNative,
	TimeZoneName,
	UnitWithValue,
	UTCOffset,
	WeekDay,
	WeekdayOptions,
} from 'src/types';
import { addDate } from 'src/utils/calculation';
import {
	_dateArgsToDate,
	_formatDate,
	_hasChronosProperties,
	_normalizeOffset,
	_resolveNativeTzName,
	_throwInvalidDate,
} from 'src/utils/helpers';
import { extractMinutesFromUTC, getNativeTimeZoneId } from 'src/utils/misc';
import { toPascalCase } from 'toolbox-x/change-case';
import { isNotEmptyObject, isNumber, isPascalCase } from 'toolbox-x/guards';
import type { Enumerate, NumberRange } from 'toolbox-x/types/number';
import type { LooseLiteral, TupleOf } from 'toolbox-x/types/utils';

/** Date parts for `Chronos` as `Record<part, number>` */
type $DateParts = {
	year: number;
	month: NumberRange<1, 12>;
	date: NumberRange<1, 31>;
	hour: Enumerate<24>;
	minute: Enumerate<60>;
	second: Enumerate<60>;
	millisecond: Milliseconds;
};

/**
 * @class Creates a new immutable `Chronos` instance.
 *      - **Note**: *If a date is provided **without a time component**, the instance will default to `00:00:00.000` UTC
 *        and convert it to the **equivalent local time** using the current environment's UTC offset.*
 *
 * @param value - A date value (`number`, `string`, `Date`, or `Chronos` object).
 *
 * @remarks
 * - If a string is provided, it should be in a format that can be parsed by the {@link Date} constructor.
 * - If a number is provided, it should be a timestamp (milliseconds since the Unix epoch).
 * - If a `Date` or `Chronos` object is provided, it will be handled internally to parse the date value.
 *
 * **It also accepts number values as following:**
 * - **`year, month, date, hours, minutes, seconds, milliseconds`**: Individual components of a date-time to construct a `Chronos` instance.
 *   - **`year`**: A number representing the year. If the year is between 0 and 99, it will be assumed to be the year 1900 + the provided year.
 *   - **`month`**: A number between 1 and 12 representing the month (1 for January, 12 for December).
 *   - **`date`**: A number between 1 and 31 representing the day of the month.
 *   - **`hours`**: A number between 0 and 23 representing the hour of the day.
 *   - **`minutes`**: A number between 0 and 59 representing the minutes past the hour.
 *   - **`seconds`**: A number between 0 and 59 representing the seconds past the minute.
 *   - **`milliseconds`**: A number between 0 and 999 representing the milliseconds past the second.
 *
 * @returns Instance of `Chronos` with all methods and properties.
 */
export class Chronos<Tz extends ChronosTimeZone = 'System'> {
	readonly #date: Date;
	#offset: UTCOffset;
	#ORIGIN: ChronosMethods | 'root';

	static #plugins = new Set<ChronosPlugin>();

	/** Use `readonly and/or private` methods outside `Chronos`. Purpose: Plugin creation. */
	protected static [INTERNALS]: ChronosInternals = {
		internalDate(instance) {
			return instance.#date;
		},

		offset(instance) {
			return instance.#offset;
		},

		withOrigin(i, origin, offset, tzName, tzId, tracker) {
			return i.#withOrigin(origin as ChronosMethods, offset, tzName, tzId, tracker);
		},

		toNewDate(instance, value) {
			return instance.#toNewDate(value);
		},

		cast(date) {
			return Chronos.#cast(date);
		},
	};

	/** Origin of the `Chronos` instance (Method that created `new Chronos`), useful for tracking instance. */
	origin: ChronosMethods | 'root';

	/**
	 * * `Chronos` date/time as Native JS `Date` object.
	 *
	 * - Also accessible via {@link toDate} instance method.
	 */
	native: Date;

	/**
	 * * Current (time zone) UTC offset in `UTC±HH:mm` format.
	 *
	 * - Also accessible via {@link getTimeZoneOffset} instance method without `UTC` prefix (returns in `±HH:mm` format).
	 */
	utcOffset: UTCOffset;

	/**
	 * Represents the current timezone name (e.g., `"Bangladesh Standard Time"`), or falls back to the corresponding timezone identifier (e.g., `"Asia/Dhaka"`) if no name can be resolved.
	 *
	 * @remarks
	 * - Invoking the {@link https://chronos-date.vercel.app/docs/plugins/timezone-plugin#timezone timeZone} method sets the timezone name that corresponds to the specified UTC offset, or the UTC offset itself if no name exists. For more details on this behavior, see {@link https://chronos-date.vercel.app/docs/plugins/timezone-plugin#gettimezonename getTimeZoneName}.
	 * - To retrieve the local system's native timezone name (or its identifier if the name is unavailable), use the {@link $getNativeTimeZoneName} instance method.
	 */
	timeZoneName: LooseLiteral<TimeZoneName>;

	/**
	 * Represents the current timezone context, which can be a single identifier, an array of equivalent identifiers, or a UTC offset.
	 *
	 * - **{@link $TimeZoneIdentifier}** — e.g., `"Asia/Dhaka"`. Returned when the {@link https://chronos-date.vercel.app/docs/plugins/timezone-plugin#timezone timeZone} method has not been invoked. It is default behavior.
	 * - **Array of {@link $TimeZoneIdentifier}** — e.g., `[ 'Asia/Calcutta', 'Asia/Colombo' ]`, used when multiple timezones share the same UTC offset such as `"UTC+05:30"`.
	 * - **{@link UTCOffset}** — e.g., `"UTC+06:45"` or `"UTC+02:15"`, returned when no named timezone corresponds to a given offset.
	 *
	 * @remarks
	 * - By default, when {@link https://chronos-date.vercel.app/docs/plugins/timezone-plugin#timezone timeZone} is not applied, a single {@link $TimeZoneIdentifier} string is provided.
	 * - When applied, it may instead return a single identifier string, an array of equivalent identifiers or a UTC offset string.
	 * - To retrieve the local system's native timezone identifier, use the {@link $getNativeTimeZoneId} instance method.
	 */
	timeZoneId: TimeZoneId;

	/** Tracker to identify the instance created by {@link https://chronos-date.vercel.app/docs/plugins/timezone-plugin#timezone timeZone} method */
	protected $tzTracker?: $TimeZoneIdentifier | TimeZone | UTCOffset;

	/**
	 * * Creates a new immutable `Chronos` instance from current date & time (UTC).
	 *
	 * @returns Instance of `Chronos` with all methods and properties.
	 */
	constructor();

	/**
	 * * Creates a new immutable `Chronos` instance.
	 *
	 * @param value - A date value in `number`, it should be a timestamp (milliseconds since the Unix epoch).
	 *
	 * @returns Instance of `Chronos` with all methods and properties.
	 */
	constructor(value: number);

	/**
	 * * Creates a new immutable `Chronos` instance.
	 *
	 * **Note**: *If a date is provided **without a time component**, the instance will default to `00:00:00.000` UTC and convert it to the **equivalent local time** using the current environment's UTC offset.*
	 *
	 * @param value - A date value in `string`, it should be in a format that can be parsed by the {@link Date} constructor.
	 *
	 * @returns Instance of `Chronos` with all methods and properties.
	 */
	constructor(value: string);

	/**
	 * * Creates a new immutable `Chronos` instance.
	 *
	 * @param value - A date value as {@link Date} object.
	 *
	 * @returns Instance of `Chronos` with all methods and properties.
	 */
	constructor(value: Date);

	/**
	 * * Creates a new immutable `Chronos` instance.
	 *
	 * @param value - A date value as `Chronos` object.
	 *
	 * @returns Instance of `Chronos` with all methods and properties.
	 */
	constructor(value: Chronos);

	/**
	 * * Creates a new immutable `Chronos` instance.
	 *
	 * **Note**: *If a date is provided **without a time component**, the instance will default to `00:00:00.000` UTC and convert it to the **equivalent local time** using the current environment's UTC offset.*
	 *
	 * @param year The full year designation is required for cross-century date accuracy. If year is between 0 and 99, year is assumed to be 1900 + year.
	 * @param month The month as a `number` between 1 and 12 (January to December).
	 * @param date The date as a `number` between 1 and 31.
	 * @param hours Must be supplied if minutes is supplied. A `number` from 0 to 23 (midnight to 11pm) that specifies the hour.
	 * @param minutes Must be supplied if seconds is supplied. A `number` from 0 to 59 that specifies the minutes.
	 * @param seconds Must be supplied if milliseconds is supplied. A `number` from 0 to 59 that specifies the seconds.
	 * @param ms A `number` from 0 to 999 that specifies the milliseconds.
	 *
	 * @returns Instance of `Chronos` with all methods and properties.
	 */
	constructor(
		year: number,
		month?: NumberRange<1, 12>,
		date?: NumberRange<1, 31>,
		hours?: Enumerate<24>,
		minutes?: Enumerate<60>,
		seconds?: Enumerate<60>,
		ms?: Milliseconds
	);

	/**
	 * * Creates a new immutable `Chronos` instance.
	 *
	 * **Note**: *If a date is provided **without a time component**, the instance will default to `00:00:00.000` UTC and convert it to the **equivalent local time** using the current environment's UTC offset.*
	 *
	 * @param year The full year designation is required for cross-century date accuracy. If year is between 0 and 99, year is assumed to be 1900 + year.
	 * @param month The month as a `number` between 1 and 12 (January to December).
	 * @param date The date as a `number` between 1 and 31.
	 * @param hours Must be supplied if minutes is supplied. A `number` from 0 to 23 (midnight to 11pm) that specifies the hour.
	 * @param minutes Must be supplied if seconds is supplied. A `number` from 0 to 59 that specifies the minutes.
	 * @param seconds Must be supplied if milliseconds is supplied. A `number` from 0 to 59 that specifies the seconds.
	 * @param ms A `number` from 0 to 999 that specifies the milliseconds.
	 *
	 * @returns Instance of `Chronos` with all methods and properties.
	 */
	constructor(
		year: number,
		month?: number,
		date?: number,
		hours?: number,
		minutes?: number,
		seconds?: number,
		ms?: number
	);

	/**
	 * * Creates a new immutable `Chronos` instance.
	 *
	 * **Note**: *If a date is provided **without a time component**, the instance will default to `00:00:00.000` UTC and convert it to the **equivalent local time** using the current environment's UTC offset.*
	 *
	 * @param value - A date value (`number`, `string`, `Date`, or `Chronos` object).
	 * - If a `string` is provided, it should be in a format that can be parsed by the `Date` constructor.
	 * - If a `number` is provided, it should be a timestamp (milliseconds since the Unix epoch).
	 * - If a `Date` object is provided, it will be used as is.
	 * - If a `Chronos` object is provided, it will be used directly.
	 *
	 * @returns Instance of `Chronos` with all methods and properties.
	 */
	constructor(value?: ChronosInput);

	/**
	 * * Creates a new immutable `Chronos` instance.
	 *
	 * **Note**: *If a date is provided **without a time component**, the instance will default to `00:00:00.000` UTC and convert it to the **equivalent local time** using the current environment's UTC offset.*
	 *
	 * @param valueOrYear The value in `number`, `string`, `Date` or `Chronos` format or the full year designation is required for cross-century date accuracy. If year is between 0 and 99, year is assumed to be 1900 + year.
	 * @param month The month as a `number` between 1 and 12 (1: January to 12: December).
	 * @param date The date as a `number` between 1 and 31.
	 * @param hours Must be supplied if minutes is supplied. A `number` from 0 to 23 (midnight to 11pm) that specifies the hour.
	 * @param minutes Must be supplied if seconds is supplied. A `number` from 0 to 59 that specifies the minutes.
	 * @param seconds Must be supplied if milliseconds is supplied. A `number` from 0 to 59 that specifies the seconds.
	 * @param ms A `number` from 0 to 999 that specifies the milliseconds.
	 *
	 * @returns Instance of `Chronos` with all methods and properties.
	 */
	constructor(
		valueOrYear?: ChronosInput,
		month?: NumberRange<1, 12>,
		date?: NumberRange<1, 31>,
		hours?: Enumerate<24>,
		minutes?: Enumerate<60>,
		seconds?: Enumerate<60>,
		ms?: Milliseconds
	) {
		if (isNumber(valueOrYear) && isNumber(month)) {
			this.#date = new Date(
				valueOrYear,
				month - 1,
				date ?? 1,
				hours ?? 0,
				minutes ?? 0,
				seconds ?? 0,
				ms ?? 0
			);
			this.native = this.#date;
		} else {
			this.#date = this.#toNewDate(valueOrYear);
			this.native = this.#date;
		}

		this.#ORIGIN = 'root';
		this.origin = this.#ORIGIN;
		this.#offset = `UTC${this.getUTCOffset()}`;
		this.utcOffset = this.#offset;
		this.timeZoneName = this.$getNativeTimeZoneName();
		this.timeZoneId = this.$getNativeTimeZoneId();
	}

	// ! ======= Symbol Methods ======= //

	*[Symbol.iterator](): IterableIterator<[string, number]> {
		yield ['year', this.year];
		yield ['month', this.month];
		yield ['isoMonth', this.isoMonth];
		yield ['date', this.date];
		yield ['weekDay', this.weekDay];
		yield ['isoWeekDay', this.isoWeekDay];
		yield ['hour', this.hour];
		yield ['minute', this.minute];
		yield ['second', this.second];
		yield ['millisecond', this.millisecond];
		yield ['timestamp', this.getTimeStamp()];
		yield ['unix', this.unix];
	}

	[Symbol.toPrimitive](hint: string): string | number {
		if (hint === 'number') return this.getTimeStamp();
		return this.toLocalISOString();
	}

	[Symbol.replace](string: string, replacement: string): string {
		return string.replace(this.#removeUTCFromISO(), replacement);
	}

	[Symbol.search](string: string): number {
		return string.indexOf(this.#removeUTCFromISO());
	}

	[Symbol.split](string: string): string[] {
		return string.split(this.#removeUTCFromISO());
	}

	[Symbol.match](string: string): RegExpMatchArray | null {
		const [datePart, timePart] = this.toLocalISOString().split('.')[0].split('T');

		const fuzzyDate = datePart.replace(/-/g, '[-/]?'); // Allow 2025-09-01, 2025/09/01, or 20250901
		const fuzzyTime = timePart?.replace(/:/g, '[:.]?'); // Allow 13:26:00, 13.26.00, or 132600

		const pattern = timePart ? `${fuzzyDate}(?:[T ]?${fuzzyTime})?` : fuzzyDate;

		return string.match(new RegExp(pattern));
	}

	get [Symbol.toStringTag](): string {
		return this.toLocalISOString();
	}

	get [Symbol.isConcatSpreadable](): boolean {
		return true;
	}

	// ! ======= Special Public Methods ======= //

	/**
	 * @instance Retrieves the local system's current time zone name (e.g., `"Bangladesh Standard Time"`), or falls back to its corresponding IANA time zone identifier (e.g., `"Asia/Dhaka"`) if the name cannot be determined.
	 *
	 * @remarks
	 * - This method always reflects the local machine's time zone if `tzId` is parameter is omitted.
	 * - {@link https://chronos-date.vercel.app/docs/plugins/timezone-plugin#timezone timeZone}, {@link utc}, or {@link toUTC} methods have no effects on this method.
	 * - To access the time zone name of a modified or converted instance, use the {@link timeZoneName} public property instead.
	 *
	 * @param tzId Optional time zone identifier to get time zone name for that specific identifier if available.
	 *
	 * @returns The resolved time zone name or its IANA identifier as a fallback.
	 */
	$getNativeTimeZoneName(tzId?: $TimeZoneIdentifier): $NativeTzNameOrId {
		const $tzId = tzId || getNativeTimeZoneId();

		return _resolveNativeTzName($tzId, 'long', this.#date) ?? $tzId;
	}

	/**
	 * @instance Retrieves the IANA time zone identifier (e.g., `"Asia/Dhaka"`, `"Africa/Harare"`) for the local system's current time zone.
	 *
	 * @remarks
	 * - This method always returns the identifier of the local machine's time zone.
	 * - {@link https://chronos-date.vercel.app/docs/plugins/timezone-plugin#timezone timeZone}, {@link utc}, or {@link toUTC} methods have no effects on this method.
	 * - To obtain the identifier(s) of a modified or converted instance, use the {@link timeZoneId} public property instead.
	 *
	 * @returns The local system's IANA time zone identifier.
	 */
	$getNativeTimeZoneId(): TimeZoneIdNative {
		return getNativeTimeZoneId();
	}

	// ! ======= Private Methods ======= //

	/** Get timestamp (milliseconds since midnight, January 1, 1970 UTC) of the current instance, not the true `Date`. */
	get #timestamp(): number {
		return this.#date.getTime();
	}

	/**
	 * @private Method to create native `Date` instance from date-like data types.
	 * @param value The value to convert into `Date`.
	 * @returns Instance of native `Date` object.
	 */
	#toNewDate(value?: ChronosInput): Date {
		const date = value instanceof Chronos ? value.toDate() : _dateArgsToDate(value);

		_throwInvalidDate(date);

		return date;
	}

	/**
	 * @private Method to tag origin and other properties to the `Chronos` instance.
	 *
	 * @param origin Origin of the instance, the method name from where it was created.
	 * @param offset Optional UTC offset in `UTC±HH:mm` format.
	 * @param tzName Optional time zone name to set.
	 * @param tzId Optional time zone identifier(s) to set.
	 * @param tzTracker Optional tracker to identify the instance created by {@link https://chronos-date.vercel.app/docs/plugins/timezone-plugin#timezone timeZone} method.
	 * @returns The `Chronos` instance with the specified origin and other properties.
	 */
	#withOrigin(
		origin: ChronosMethods,
		offset?: UTCOffset,
		tzName?: LooseLiteral<TimeZoneName>,
		tzId?: TimeZoneId,
		tzTracker?: $TimeZoneIdentifier | TimeZone | UTCOffset
	): Chronos<Tz> {
		const instance = new Chronos(this.#date);
		instance.#ORIGIN = origin;
		instance.origin = origin;

		if (offset) {
			instance.#offset = offset;
			instance.utcOffset = offset;
		}

		if (tzName) instance.timeZoneName = tzName;
		if (tzId) instance.timeZoneId = tzId;
		if (tzTracker) instance.$tzTracker = tzTracker;

		instance.native = instance.toDate();

		return instance;
	}

	/**
	 * @private Method to pass all the current states to the provided `Chronos` instance.
	 * @param instance States to pass to the `Chronos` instance.
	 * @param origin Origin of the instates (which method created the instance).
	 * @returns The provided instance with all the current states.
	 */
	#cloneStates(instance: Chronos, origin: ChronosMethods): Chronos<Tz> {
		return instance.#withOrigin(
			origin,
			this.#offset,
			this.timeZoneName,
			this.timeZoneId,
			this.$tzTracker
		);
	}

	/**
	 * @private Formats the current `Chronos` date using the specified template.
	 *
	 * @param format - The desired date format.
	 * @param useUTC - Whether to use UTC or local time.
	 * @returns Formatted date string.
	 */
	#format(format: string, useUTC = false): string {
		const $date = this.#date;
		const $utcDate = this.toDate();

		/** Get unit value for {@link $date} or {@link $utcDate} for specific unit */
		const _getUnitValue = (suffix: $DateUnit): number => {
			return useUTC ? $utcDate[`getUTC${suffix}`]() : $date[`get${suffix}`]();
		};

		const y = _getUnitValue('FullYear'),
			mo = _getUnitValue('Month'),
			d = _getUnitValue('Day'),
			dt = _getUnitValue('Date'),
			h = _getUnitValue('Hours'),
			m = _getUnitValue('Minutes'),
			s = _getUnitValue('Seconds'),
			ms = _getUnitValue('Milliseconds');

		const offset = useUTC ? 'Z' : this.getTimeZoneOffset();

		return _formatDate(format, y, mo, d, dt, h, m, s, ms, offset);
	}

	/**
	 * @private Returns ISO string for the current date with removed timezone/utc part.
	 * @param local Whether to use {@link toLocalISOString()} method or not. Defaults to `true`.
	 * @returns Modified ISO string for the current date with removed timezone/utc part.
	 */
	#removeUTCFromISO(local = true): string {
		const search = /\.\d+(Z|[+-]\d{2}:\d{2})?$/;

		return local
			? this.toLocalISOString().replace(search, '')
			: this.toISOString().replace(search, '');
	}

	/** Returns string representation of the time zone offset and name, e.g. `GMT+06:00 (Bangladesh Standard Time)`. */
	#getOffsetWithZoneName(): string {
		return this.#offset
			.replace('UTC', 'GMT')
			.replace(':', '')
			.concat(` (${this.timeZoneName})`);
	}

	// ! ======= Getter Methods ======= //

	/** Gets the full year of the date. */
	get year(): number {
		return this.#date.getFullYear();
	}

	/** Gets the month (0-11) of the date. */
	get month(): Enumerate<12> {
		return this.#date.getMonth() as Enumerate<12>;
	}

	/** Gets the day of the month (1-31). */
	get date(): NumberRange<1, 31> {
		return this.#date.getDate() as NumberRange<1, 31>;
	}

	/** Gets the day of the week (0-6, where 0 is Sunday). */
	get weekDay(): Enumerate<7> {
		return this.#date.getDay() as Enumerate<7>;
	}

	/** Gets the hour (0-23) of the date. */
	get hour(): Enumerate<24> {
		return this.#date.getHours() as Enumerate<24>;
	}

	/** Gets the minute (0-59) of the date. */
	get minute(): Enumerate<60> {
		return this.#date.getMinutes() as Enumerate<60>;
	}

	/** Gets the second (0-59) of the date. */
	get second(): Enumerate<60> {
		return this.#date.getSeconds() as Enumerate<60>;
	}

	/** Gets the millisecond (0-999) of the date. */
	get millisecond(): Milliseconds {
		return this.#date.getMilliseconds() as Milliseconds;
	}

	/** Gets ISO weekday: 1 = Monday, 7 = Sunday */
	get isoWeekDay(): NumberRange<1, 7> {
		const day = this.weekDay;

		return day === 0 ? 7 : day;
	}

	/** Gets ISO month (1–12 instead of 0–11) */
	get isoMonth(): NumberRange<1, 12> {
		return (this.month + 1) as NumberRange<1, 12>;
	}

	/** Returns the Unix timestamp (seconds since the Unix epoch: January 1, 1970, UTC). */
	get unix(): number {
		return Math.floor(this.getTimeStamp() / 1000);
	}

	/** Gets the time value in milliseconds since midnight, January 1, 1970 UTC. */
	get timestamp(): number {
		return this.getTimeStamp();
	}

	/**
	 * @getter Returns the time value in seconds since midnight, January 1, 1970 UTC.
	 * @remarks Converted from {@link getTimeStamp} method (an alias for {@link unix} getter).
	 */
	get epochSeconds(): number {
		return this.unix;
	}

	/**
	 * @getter Returns the time value in milliseconds since midnight, January 1, 1970 UTC.
	 * @remarks A simple wrapper over native {@link Date.getTime} method (internally uses {@link getTimeStamp} method).
	 */
	get epochMilliseconds(): number {
		return this.getTimeStamp();
	}

	/**
	 * @getter Returns the time value in nanoseconds since midnight, January 1, 1970 UTC.
	 * @remarks It does not return the actual nanoseconds, it converts milliseconds to nanoseconds bigint for working with `Temporal`.
	 */
	get epochNanoseconds(): bigint {
		return BigInt(this.getTimeStamp() * 1_000_000);
	}

	/** * Gets the last date (number) of the current month `(28, 29, 30 or 31)`. */
	get lastDateOfMonth(): NumberRange<28, 31> {
		return this.daysInMonth();
	}

	// ! ======= Protocol Methods ======= //

	/** @instance Returns a debug-friendly string for `console.log` or `util.inspect`. */
	inspect(): string {
		return `[Chronos ${this.toLocalISOString()}]`;
	}

	/** @instance Enables `JSON.stringify` to show readable output. Calls {@link toLocalISOString} method. */
	toJSON(): string {
		return this.toLocalISOString();
	}

	/** @instance Enables arithmetic and comparison operations (e.g., `+new Chronos()`). Calls {@link getTimeStamp} method. */
	valueOf(): number {
		return this.getTimeStamp();
	}

	// ! ======= Instance Methods ======= //

	/** @instance Clones and returns exactly same `Chronos` instance. */
	clone(): Chronos<Tz> {
		return new Chronos(this.#date).#withOrigin(
			this.#ORIGIN as ChronosMethods,
			this.#offset,
			this.timeZoneName,
			this.timeZoneId,
			this.$tzTracker
		);
	}

	/** @instance Gets the native `Date` instance of the current `Chronos`. */
	toDate(): Date {
		const targetOffset = extractMinutesFromUTC(this.#offset); // e.g. +120 for Helsinki
		const systemOffset = this.getUTCOffsetMinutes(); // e.g. +360 for Dhaka
		const adjustmentMs = (targetOffset - systemOffset) * 60_000; // how many ms added before
		return new Date(this.#timestamp - adjustmentMs);
	}

	/** @instance Returns a string representation of the date and time. */
	toString(): string {
		return this.#format('dd mmm DD YYYY HH:mm:ss ').concat(this.#getOffsetWithZoneName());
	}

	/** @instance Returns current instance's date as a string value. */
	toDateString(): string {
		return this.#format('dd mmm DD YYYY');
	}

	/** @instance Returns current instance's time as a string value. */
	toTimeString(): string {
		return this.#format('HH:mm:ss ').concat(this.#getOffsetWithZoneName());
	}

	/**
	 * @instance Returns a date converted to a string using Universal Coordinated Time (UTC).
	 * @remarks A simple wrapper over native {@link Date.toUTCString}.
	 */
	toUTCString(): string {
		return this.toDate().toUTCString();
	}

	/** @instance Returns a date as a string value in ISO format (UTC). */
	toISOString(): ISODateTimeString {
		return this.toDate().toISOString() as ISODateTimeString;
	}

	/** @instance Returns ISO time string in appropriate time zone with offset. */
	toLocalISOString(): ISODateTimeString<'local'> {
		return this.#format('YYYY-MM-DDTHH:mm:ss.mssZZ') as ISODateTimeString<'local'>;
	}

	/**
	 * @instance Wrapper over native {@link Date.toLocaleString} with improved type system.
	 * @description Converts a date and time to a string by using the current or specified locale.
	 *
	 * @param locales A locale string, array of locale strings, {@link Intl.Locale} object, or array of {@link Intl.Locale} objects that contain one or more language or locale tags (see: {@link LocalesArguments}). If you include more than one locale string, list them in descending order of priority so that the first entry is the preferred locale. If you omit this parameter, the default locale of the JavaScript runtime is used.
	 * @param options An object that contains one or more properties that specify comparison options (see: {@link DateTimeFormatOptions}).
	 */
	toLocaleString(locales?: LocalesArguments, options?: DateTimeFormatOptions): string {
		return this.#date.toLocaleString(locales, options);
	}

	/**
	 * @instance Returns the time value in milliseconds since midnight, January 1, 1970 UTC.
	 * @remarks A simple wrapper over native {@link Date.getTime}.
	 */
	getTimeStamp(): number {
		return this.toDate().getTime();
	}

	/**
	 * @instance Formats the current date into a custom string format (local time by default).
	 *
	 * @param format - The desired format string (Default: `dd, mmm DD, YYYY HH:mm:ss` → e.g., `Sun, Apr 06, 2025 16:11:55`).
	 *
	 * - To output raw text (i.e., not interpreted as a date token), wrap it in square brackets.
	 * - For example, `[Today is] ddd` results in `Today is Sunday`, and `YYYY[ year]` results in `2025 year`.
	 *
	 * - Supported format tokens include: `YYYY`, `YY`, `mmmm`, `mmm`, `MM`, `M`, `DD`, `D`, `dd`, `ddd`, `Do`, `HH`, `H`, `hh`, `h`, `mm`, `m`, `ss`, `s`, `ms`, `mss`, `a`, `A`, `ZZ` and `Z`.
	 * - *Any token not wrapped in brackets will be parsed and replaced with its corresponding date component.*
	 * - Please refer to {@link https://chronos-date.vercel.app/docs/chronos/format#format-tokens format tokens} for details.
	 *
	 * @param useUTC - Optional boolean to format the date using UTC time.
	 * When `true`, it behaves like `formatUTC()` and outputs time based on UTC offset. Defaults to `false`.
	 *
	 * @returns Formatted date string using the specified format.
	 * Uses local time by default unless `useUTC` is set to `true`.
	 */
	format(format?: string, useUTC = false): string {
		return this.#format(format || 'dd, mmm DD, YYYY HH:mm:ss', useUTC);
	}

	/**
	 * @instance Formats the date into a predefined strict string format using local time or UTC.
	 *
	 * @remarks Offers `over 21,300` predefined formats with full IntelliSense support.
	 *
	 * @param format - The desired format string. Defaults to `'dd, mmm DD, YYYY HH:mm:ss'`
	 *                 (e.g., `'Sun, Apr 06, 2025 16:11:55'`).
	 *	- Please refer to {@link https://chronos-date.vercel.app/docs/chronos/format#format-tokens format tokens} for details.
	 *
	 * @param useUTC - If `true`, formats the date in UTC (equivalent to `formatUTC()`).
	 *                 Defaults to `false` (local time).
	 * @returns A formatted date string in the specified format.
	 */
	formatSafe(format?: SafeFormat, useUTC = false): string {
		return this.#format(format || 'dd, mmm DD, YYYY HH:mm:ss', useUTC);
	}

	/**
	 * @instance Formats the date into a custom string format (UTC time).
	 *
	 * @param format - The desired format (Default format is `dd, mmm DD, YYYY HH:mm:ss:mss` = `Sun, Apr 06, 2025 16:11:55:379`).
	 *
	 * - To output raw text (i.e., not interpreted as a date token), wrap it in square brackets.
	 * - For example, `[Today is] ddd` results in `Today is Sunday`, and `YYYY[ year]` results in `2025 year`.
	 *
	 * - Supported format tokens include: `YYYY`, `YY`, `mmmm`, `mmm`, `MM`, `M`, `DD`, `D`, `dd`, `ddd`, `Do`, `HH`, `H`, `hh`, `h`, `mm`, `m`, `ss`, `s`, `ms`, `mss`, `a`, `A`, `ZZ` and `Z`.
	 * - *Any token not wrapped in brackets will be parsed and replaced with its corresponding date component.*
	 * - Please refer to {@link https://chronos-date.vercel.app/docs/chronos/format#format-tokens format tokens} for details.
	 *
	 * @returns Formatted date string in desired format (UTC time).
	 */
	formatUTC(format: string = 'dd, mmm DD, YYYY HH:mm:ss:mss'): string {
		return this.#format(format, true);
	}

	/**
	 * @instance Adds seconds and returns a new immutable instance.
	 * @param seconds - Number of seconds to add.
	 * @returns A new `Chronos` instance with the updated date.
	 */
	addSeconds(seconds: number): Chronos<Tz> {
		return this.#cloneStates(this.add(seconds, 'second'), 'addSeconds');
	}

	/**
	 * @instance Adds minutes and returns a new immutable instance.
	 * @param minutes - Number of minutes to add.
	 * @returns A new `Chronos` instance with the updated date.
	 */
	addMinutes(minutes: number): Chronos<Tz> {
		return this.#cloneStates(this.add(minutes, 'minute'), 'addMinutes');
	}

	/**
	 * @instance Adds hours and returns a new immutable instance.
	 * @param hours - Number of hours to add.
	 * @returns A new `Chronos` instance with the updated date.
	 */
	addHours(hours: number): Chronos<Tz> {
		return this.#cloneStates(this.add(hours, 'hour'), 'addHours');
	}

	/**
	 * @instance Adds days and returns a new immutable instance.
	 * @param days - Number of days to add.
	 * @returns A new `Chronos` instance with the updated date.
	 */
	addDays(days: number): Chronos<Tz> {
		return this.#cloneStates(this.add(days, 'day'), 'addDays');
	}

	/**
	 * @instance Adds weeks and returns a new immutable instance.
	 * @param weeks - Number of weeks to add.
	 * @returns A new `Chronos` instance with the updated date.
	 */
	addWeeks(weeks: number): Chronos<Tz> {
		return this.#cloneStates(this.add(weeks, 'week'), 'addWeeks');
	}

	/**
	 * @instance Adds months and returns a new immutable instance.
	 * @param months - Number of months to add.
	 * @returns A new `Chronos` instance with the updated date.
	 */
	addMonths(months: number): Chronos<Tz> {
		return this.#cloneStates(this.add(months, 'month'), 'addMonths');
	}

	/**
	 * @instance Adds years and returns a new immutable instance.
	 * @param years - Number of years to add.
	 * @returns A new `Chronos` instance with the updated date.
	 */
	addYears(years: number): Chronos<Tz> {
		return this.#cloneStates(this.add(years, 'year'), 'addYears');
	}

	/**
	 * @instance Checks if the current year is a leap year.
	 * - A year is a leap year if it is divisible by 4, but not divisible by 100, unless it is also divisible by 400.
	 * - For example, 2000 and 2400 are leap years, but 1900 and 2100 are not.
	 * @param year - Optional year to check. Default is the year from current `Chronos` instance.
	 * @returns `true` if the year is a leap year, `false` otherwise.
	 */
	isLeapYear(year?: number): boolean {
		return isLeapYear(year ?? this.year);
	}

	/** @instance Checks if another date is exactly equal to this one. */
	isEqual(other: ChronosInput): boolean {
		return this.#timestamp === Chronos.#cast(other).#timestamp;
	}

	/** @instance Checks if another date is exactly equal to or before this one. */
	isEqualOrBefore(other: ChronosInput): boolean {
		return this.#timestamp <= Chronos.#cast(other).#timestamp;
	}

	/** @instance Checks if another date is exactly equal to or after this one. */
	isEqualOrAfter(other: ChronosInput): boolean {
		return this.#timestamp >= Chronos.#cast(other).#timestamp;
	}

	/**
	 * @instance Checks if another date is the same as this one in a specific unit.
	 * @param other The other date to compare.
	 * @param unit The unit to compare. Default is `'millisecond'`.
	 * @param weekStartsOn Optional: Day the week starts on (0 = Sunday, 1 = Monday). Default is `0`. Applicable when {@link unit} is `'week'`.
	 */
	isSame(
		other: ChronosInput,
		unit: TimeUnit = 'millisecond',
		weekStartsOn: Enumerate<7> = 0
	): boolean {
		return (
			this.startOf(unit, weekStartsOn).#timestamp ===
			Chronos.#cast(other).startOf(unit, weekStartsOn).#timestamp
		);
	}

	/**
	 * @instance Checks if this date is before another date in a specific unit.
	 * @param other The other date to compare.
	 * @param unit The unit to compare. Default is ``millisecond``.
	 * @param weekStartsOn Optional: Day the week starts on (0 = Sunday, 1 = Monday). Default is `0`. Applicable when {@link unit} is `'week'`.
	 */
	isBefore(
		other: ChronosInput,
		unit: TimeUnit = 'millisecond',
		weekStartsOn: Enumerate<7> = 0
	): boolean {
		return (
			this.startOf(unit, weekStartsOn).#timestamp <
			Chronos.#cast(other).startOf(unit, weekStartsOn).#timestamp
		);
	}

	/**
	 * @instance Checks if this date is after another date in a specific unit.
	 * @param other The other date to compare.
	 * @param unit The unit to compare. Default is `'millisecond'`.
	 * @param weekStartsOn Optional: Day the week starts on (0 = Sunday, 1 = Monday). Default is `0`. Applicable when {@link unit} is `'week'`.
	 */
	isAfter(
		other: ChronosInput,
		unit: TimeUnit = 'millisecond',
		weekStartsOn: Enumerate<7> = 0
	): boolean {
		return (
			this.startOf(unit, weekStartsOn).#timestamp >
			Chronos.#cast(other).startOf(unit, weekStartsOn).#timestamp
		);
	}

	/**
	 * @instance Checks if this date is the same or before another date in a specific unit.
	 * @param other The other date to compare.
	 * @param unit The unit to compare. Default is `'millisecond'`.
	 * @param weekStartsOn Optional: Day the week starts on (0 = Sunday, 1 = Monday). Default is `0`. Applicable when {@link unit} is `'week'`.
	 */
	isSameOrBefore(
		other: ChronosInput,
		unit: TimeUnit = 'millisecond',
		weekStartsOn: Enumerate<7> = 0
	): boolean {
		return (
			this.isSame(other, unit, weekStartsOn) || this.isBefore(other, unit, weekStartsOn)
		);
	}

	/**
	 * @instance Checks if this date is the same or after another date in a specific unit.
	 * @param other The other date to compare.
	 * @param unit The unit to compare. Default is `'millisecond'`.
	 * @param weekStartsOn Optional: Day the week starts on (0 = Sunday, 1 = Monday). Default is `0`. Applicable when {@link unit} is `'week'`.
	 */
	isSameOrAfter(
		other: ChronosInput,
		unit: TimeUnit = 'millisecond',
		weekStartsOn: Enumerate<7> = 0
	): boolean {
		return (
			this.isSame(other, unit, weekStartsOn) || this.isAfter(other, unit, weekStartsOn)
		);
	}

	/**
	 * @instance Checks if the current date is between the given start and end dates.
	 *
	 * @param start - The start of the range.
	 * @param end - The end of the range.
	 * @param inclusive - Specifies whether the comparison is inclusive or exclusive:
	 * - `'[]'`: inclusive of both start and end (≥ start and ≤ end)
	 * - `'[)'`: inclusive of start, exclusive of end (≥ start and < end)
	 * - `'(]'`: exclusive of start, inclusive of end (> start and ≤ end)
	 * - `'()'`: exclusive of both start and end (> start and < end)
	 *
	 * @returns `true` if the current date is within the specified range based on the `inclusive` mode.
	 */
	isBetween(
		start: ChronosInput,
		end: ChronosInput,
		inclusive: '[]' | '[)' | '(]' | '()' = '()'
	): boolean {
		const s = Chronos.#cast(start).getTimeStamp();
		const e = Chronos.#cast(end).getTimeStamp();
		const t = this.getTimeStamp();

		switch (inclusive) {
			case '[]':
				return t >= s && t <= e;
			case '[)':
				return t >= s && t < e;
			case '(]':
				return t > s && t <= e;
			case '()':
				return t > s && t < e;
			default:
				return false;
		}
	}

	/**
	 * @instance Checks if the date is within daylight saving time (DST).
	 * @returns Whether the date is in DST (`true` or `false`).
	 */
	isDST(): boolean {
		const year = this.year;

		const jan = new Date(year, 0, 1).getTimezoneOffset();

		const jul = new Date(year, 6, 1).getTimezoneOffset();

		return this.#date.getTimezoneOffset() < Math.max(jan, jul);
	}

	/** @instance Checks if current day is the first day of the current month. */
	isFirstDayOfMonth(): boolean {
		return this.isSame(this.firstDayOfMonth(), 'day');
	}

	/** @instance Checks if current day is the last day of the current month. */
	isLastDayOfMonth(): boolean {
		return this.isSame(this.lastDayOfMonth(), 'day');
	}

	/** @instance Returns a new `Chronos` instance set to the first day of the current month. */
	firstDayOfMonth(): Chronos<Tz> {
		const firstDate = new Date(this.year, this.month, 1);
		return this.#cloneStates(new Chronos(firstDate), 'firstDayOfMonth');
	}

	/** @instance Returns a new `Chronos` instance set to the last day of the current month. */
	lastDayOfMonth(): Chronos<Tz> {
		const lastDate = new Date(this.year, this.month + 1, 0);
		return this.#cloneStates(new Chronos(lastDate), 'lastDayOfMonth');
	}

	/**
	 * @instance Returns a new `Chronos` instance at the start of a given unit.
	 * @param unit The unit to reset (e.g., year, month, day).
	 * @param weekStartsOn Optional: Day the week starts on (0 = Sunday, 1 = Monday). Default is `0`. Applicable when {@link unit} is `'week'`.
	 */
	startOf(unit: TimeUnit, weekStartsOn: Enumerate<7> = 0): Chronos<Tz> {
		const d = new Date(this.#date);

		switch (unit) {
			case 'year':
				d.setMonth(0, 1);
				d.setHours(0, 0, 0, 0);
				break;
			case 'month':
				d.setDate(1);
				d.setHours(0, 0, 0, 0);
				break;
			case 'week': {
				const day = d.getDay();
				const diff = (day - weekStartsOn + 7) % 7;
				d.setDate(d.getDate() - diff);
				d.setHours(0, 0, 0, 0);
				break;
			}
			case 'day':
				d.setHours(0, 0, 0, 0);
				break;
			case 'hour':
				d.setMinutes(0, 0, 0);
				break;
			case 'minute':
				d.setSeconds(0, 0);
				break;
			case 'second':
				d.setMilliseconds(0);
				break;
			case 'millisecond':
				break;
		}

		return this.#cloneStates(new Chronos(d), 'startOf');
	}

	/**
	 * @instance Returns a new `Chronos` instance at the end of a given unit.
	 * @param unit The unit to adjust (e.g., year, month, day).
	 * @param weekStartsOn Optional: Day the week starts on (0 = Sunday, 1 = Monday). Default is `0`. Applicable when {@link unit} is `'week'`.
	 */
	endOf(unit: TimeUnit, weekStartsOn: Enumerate<7> = 0): Chronos<Tz> {
		const instance = this.startOf(unit, weekStartsOn).add(1, unit).add(-1, 'millisecond');

		return this.#cloneStates(instance, 'endOf');
	}

	/**
	 * @instance Returns a new `Chronos` instance with the specified unit added.
	 * @param value The number of time unit to add (can be negative).
	 * @param unit The time unit to add.
	 */
	add(value: number, unit: TimeUnit): Chronos<Tz>;

	/**
	 * @instance Returns a new `Chronos` instance with the specified units added.
	 * @param units The units to add (e.g., `{ day: 1, hour: 1 }`).
	 * @throws - {@link TypeError} If the provided units/values are invalid.
	 * @remarks Internally uses {@link addDate} to add the units.
	 */
	add(units: UnitWithValue): Chronos<Tz>;

	/**
	 * @instance Returns a new `Chronos` instance with the specified unit added.
	 * @param valueOrUnits The number of time units to add (can be negative).
	 * @param unit The time unit to add.
	 */
	add(valueOrUnits: number | UnitWithValue, unit?: TimeUnit): Chronos<Tz> {
		const date = new Date(this.#date);

		if (isNumber(valueOrUnits) && unit && unit in DATE_UNIT_SETTERS) {
			DATE_UNIT_SETTERS[unit](date, valueOrUnits);
		} else if (isNotEmptyObject(valueOrUnits)) {
			const modified = addDate(this.#date, valueOrUnits);

			return this.#cloneStates(new Chronos(modified), 'add');
		}

		return this.#cloneStates(new Chronos(date), 'add');
	}

	/**
	 * @instance Returns a new `Chronos` instance with the specified unit subtracted.
	 * @param value The number of time unit to subtract (can be negative).
	 * @param unit The time unit to add.
	 */
	subtract(value: number, unit: TimeUnit): Chronos<Tz> {
		return this.#cloneStates(this.add(-value, unit), 'subtract');
	}

	/**
	 * @instance Returns a new `Chronos` instance advanced by the specified time unit.
	 * @param unit The time unit to advance by. Default is `'day'`.
	 *
	 * @remarks Advances the date/time by exactly the specified unit while preserving other components whenever possible.
	 */
	next(unit: TimeUnit = 'day'): Chronos<Tz> {
		return this.#cloneStates(this.add(1, unit), 'next');
	}

	/**
	 * @instance Returns a new `Chronos` instance moved back by specified time unit.
	 * @param unit The time unit to move back by. Default is `'day'`.
	 *
	 * @remarks Moves the date/time backward by exactly the specified unit while preserving other components whenever possible.
	 */
	previous(unit: TimeUnit = 'day'): Chronos<Tz> {
		return this.#cloneStates(this.add(-1, unit), 'previous');
	}

	/**
	 * @instance Gets the value of a specific time unit from the date.
	 * @param unit The unit to retrieve. Type of return value is determined by `unit`.
	 */
	get<Unit extends TimeUnit>(unit: Unit): TimeUnitValue<Unit> {
		switch (unit) {
			case 'year':
				return this.year as TimeUnitValue<Unit>;
			case 'month':
				return this.isoMonth as TimeUnitValue<Unit>;
			case 'day':
				return this.date as TimeUnitValue<Unit>;
			case 'week':
				return this.getWeek() as TimeUnitValue<Unit>;
			case 'hour':
				return this.hour as TimeUnitValue<Unit>;
			case 'minute':
				return this.minute as TimeUnitValue<Unit>;
			case 'second':
				return this.second as TimeUnitValue<Unit>;
			case 'millisecond':
				return this.millisecond as TimeUnitValue<Unit>;
		}
	}

	/**
	 * @instance Returns a new `Chronos` instance with the specified unit set to the given value.
	 * @param unit The unit to modify. Type of `value` is determined by `unit`.
	 * @param value The value to set for the unit. Type of `value` is determined by `unit`.
	 */
	set<Unit extends TimeUnit>(unit: Unit, value: TimeUnitValue<Unit>): Chronos<Tz> {
		const d = new Date(this.#date);

		switch (unit) {
			case 'year':
				d.setFullYear(value);
				break;
			case 'month':
				d.setMonth(value - 1);
				break;
			case 'day':
				d.setDate(value);
				break;
			case 'week':
				return this.setWeek(value as NumberRange<1, 53>);
			case 'hour':
				d.setHours(value);
				break;
			case 'minute':
				d.setMinutes(value);
				break;
			case 'second':
				d.setSeconds(value);
				break;
			case 'millisecond':
				d.setMilliseconds(value);
				break;
		}

		return this.#cloneStates(new Chronos(d), 'set');
	}

	/**
	 * @instance Returns the difference between current and another date in the given unit.
	 * @param other The other date to compare.
	 * @param unit The unit in which to return the difference. Defaults to `'millisecond'`.
	 * @returns Difference in number (either `integer` or `float`).
	 */
	diff(other: ChronosInput, unit: TimeUnit = 'millisecond'): number {
		const time = Chronos.#cast(other);

		const msDiff = this.#timestamp - time.#timestamp;

		switch (unit) {
			case 'second':
				return msDiff / 1e3;
			case 'minute':
				return msDiff / 6e4;
			case 'hour':
				return msDiff / 3.6e6;
			case 'day':
				return msDiff / 8.64e7;
			case 'week':
				return msDiff / 6.048e8;
			case 'month': {
				const yearDiff = this.year - time.year;
				const monthDiff = this.month - time.month;

				const totalMonthDiff = yearDiff * 12 + monthDiff;
				const dayDiff = this.date - time.date;

				return totalMonthDiff + dayDiff / this.daysInMonth();
			}
			case 'year':
				return this.diff(time, 'month') / 12;
			default:
				return msDiff;
		}
	}

	/**
	 * @instance Returns a human-readable relative calendar time like "Today at 3:00 PM"
	 * @param baseDate Optional base date to compare with.
	 */
	calendar(baseDate?: ChronosInput): string {
		const base = baseDate ? Chronos.#cast(baseDate) : new Chronos();
		const input = this.startOf('day');

		const comparison = base.startOf('day');
		const diff = input.diff(comparison, 'day');

		const timeStr = this.toDate().toLocaleString('en', {
			hour: 'numeric',
			minute: '2-digit',
		});

		if (diff === 0) return `Today at ${timeStr}`;
		if (diff === 1) return `Tomorrow at ${timeStr}`;
		if (diff === -1) return `Yesterday at ${timeStr}`;

		return this.toDate().toLocaleString('en', {
			month: 'long',
			day: '2-digit',
			year: 'numeric',
			weekday: 'long',
			hour: 'numeric',
			minute: '2-digit',
		});
	}

	/** @instance Returns a short human-readable string like "2h ago", "in 5m". From `year` to `second`. */
	fromNowShort(): string {
		const now = new Chronos();
		const diffInSeconds = this.diff(now, 'second');

		const abs = Math.abs(diffInSeconds);

		const prefix = diffInSeconds >= 0 ? 'in ' : '';
		const suffix = diffInSeconds < 0 ? ' ago' : '';

		if (abs < 60) {
			return `${prefix}${Math.floor(abs)}s${suffix}`;
		} else if (abs < 3600) {
			return `${prefix}${Math.floor(abs / 60)}m${suffix}`;
		} else if (abs < 86400) {
			return `${prefix}${Math.floor(abs / 3600)}h${suffix}`;
		} else if (abs < 2592000) {
			return `${prefix}${Math.floor(abs / 86400)}d${suffix}`;
		} else if (abs < 31536000) {
			return `${prefix}${Math.floor(abs / 2592000)}mo${suffix}`;
		} else {
			return `${prefix}${Math.floor(abs / 31536000)}y${suffix}`;
		}
	}

	/**
	 * @instance Sets the date to the Monday of the specified ISO week number within the current year.
	 * This method assumes ISO week logic, where week 1 is the week containing January 4th.
	 *
	 * @param week The ISO week number (1–53) to set the date to.
	 * @returns A new `Chronos` instance set to the start (Monday) of the specified week.
	 */
	setWeek(week: NumberRange<1, 53>): Chronos<Tz> {
		const d = new Date(this.#date);

		const year = d.getFullYear();
		const jan4 = new Date(year, 0, 4);
		const dayOfWeek = jan4.getDay() || 7; // Make Sunday (0) into 7
		const weekStart = new Date(jan4);
		weekStart.setDate(jan4.getDate() - (dayOfWeek - 1)); // Move to Monday

		weekStart.setDate(weekStart.getDate() + (week - 1) * 7); // Move to target week
		d.setFullYear(weekStart.getFullYear());
		d.setMonth(weekStart.getMonth());
		d.setDate(weekStart.getDate());

		return this.#cloneStates(new Chronos(d), 'setWeek');
	}

	/**
	 * @instance Calculates the ISO 8601 week number of the year.
	 *
	 * @Remarks ISO weeks start on Monday, and the first week of the year is the one containing January 4th.
	 *
	 * @returns Week number (1–53).
	 */
	getWeek(): NumberRange<1, 53> {
		const target = this.startOf('week', 1).add(3, 'day'); // Thursday of current ISO week

		const firstThursday = new Chronos(target.year, 1, 4) // January 4
			.startOf('week', 1)
			.add(3, 'day'); // Thursday of first ISO week

		return (target.diff(firstThursday, 'week') + 1) as NumberRange<1, 53>;
	}

	/**
	 * @instance Calculates the week number of the year based on custom week start.
	 * @param weekStartsOn Optional: Day the week starts on (0 = Sunday, 1 = Monday). Default is `0`. Applicable when {@link unit} is `'week'`.
	 * @returns Week number (1-53).
	 */
	getWeekOfYear(weekStartsOn: Enumerate<7> = 0): NumberRange<1, 53> {
		const startOfFirstWeek = this.startOf('year').startOf('week', weekStartsOn);

		const week = this.startOf('week', weekStartsOn).diff(startOfFirstWeek, 'week');

		return (week + 1) as NumberRange<1, 53>;
	}

	/**
	 * @instance Returns the ISO week-numbering year for the current date.
	 *
	 * The ISO week-numbering year may differ from the calendar year.
	 * For example, January 1st may fall in the last ISO week of the previous year.
	 *
	 * @param weekStartsOn Optional: Defines the start day of the week (0 = Sunday, 1 = Monday).
	 *                     Defaults to `0` (Sunday). Use 1 for strict ISO 8601.
	 * @returns The ISO week-numbering year.
	 */
	getWeekYear(weekStartsOn: Enumerate<7> = 0): number {
		const d = this.startOf('week', weekStartsOn).add(3, 'day'); // Thursday of current ISO week
		return d.year;
	}

	/** @instance Returns day of year (1 - 366) */
	getDayOfYear(): NumberRange<1, 366> {
		const diff = this.startOf('day').diff(this.startOf('year'), 'day');
		return (diff + 1) as NumberRange<1, 366>;
	}

	/** @instance Returns number of days in current month */
	daysInMonth(): NumberRange<28, 31> {
		return new Date(this.year, this.month + 1, 0).getDate() as NumberRange<28, 31>;
	}

	/** @instance Converts to object with all date unit parts */
	toObject(): ChronosObject {
		return Object.fromEntries([...this]) as unknown as ChronosObject;
	}

	/** @instance Converts to array with all date unit parts */
	toArray(): TupleOf<number, 12> {
		return Object.values(this.toObject()) as TupleOf<number, 12>;
	}

	/**
	 * @instance Returns the **calendar quarter** (1 to 4) of the current date.
	 *
	 * @remarks
	 * A calendar year is divided into four quarters:
	 *
	 * - `Q1`: January to March
	 * - `Q2`: April to June
	 * - `Q3`: July to September
	 * - `Q4`: October to December
	 *
	 * This method strictly uses the **calendar year**. For fiscal quarters, use {@link https://chronos-date.vercel.app/docs/plugins/business-plugin#getfiscalquarter getFiscalQuarter} instead.
	 *
	 * @example
	 * new Chronos('2025-02-14').getQuarter(); // 1
	 * new Chronos('2025-08-09').getQuarter(); // 3
	 *
	 * @returns The calendar quarter number (1–4).
	 */
	getQuarter(): Quarter {
		const month = this.#date.getMonth();
		return (Math.floor(month / 3) + 1) as Quarter;
	}

	/**
	 * @instance Returns the system's current UTC offset formatted as `±HH:mm` (`+06:00` or `-07:00`).
	 *
	 * - *Unlike JavaScript's {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/getTimezoneOffset `Date.prototype.getTimezoneOffset()`}, which returns the offset in minutes **behind** UTC (positive for locations west of UTC and negative for east), this method returns the more intuitive sign format used in timezone representations (e.g., `+06:00` means 6 hours **ahead** of UTC).*
	 *
	 * @returns The (local) system's UTC offset in `±HH:mm` format.
	 */
	getUTCOffset(): $UTCOffset {
		const offset = -this.#date.getTimezoneOffset();
		const sign = offset >= 0 ? '+' : '-';

		const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');

		return `${sign}${pad(offset / 60)}:${pad(offset % 60)}` as $UTCOffset;
	}

	/**
	 * @instance Returns the timezone offset of this `Chronos` instance in `±HH:mm` format maintaining current timezone.
	 *
	 * @remarks *Unlike JavaScript's {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/getTimezoneOffset `Date.prototype.getTimezoneOffset()`}, which returns the offset in minutes **behind** UTC (positive for locations west of UTC and negative for east), this method returns the more intuitive sign format used in timezone representations (e.g., `+06:00` means 6 hours **ahead** of UTC).*
	 *
	 * @returns The timezone offset string in `±HH:mm` format maintaining the current timezone regardless of system having different one.
	 */
	getTimeZoneOffset(): $UTCOffset {
		return this.#offset.replace('UTC', '') as $UTCOffset;
	}

	/**
	 * @instance Gets the difference in minutes between Universal Coordinated Time (UTC) and the time on the local system.
	 *
	 * - *Unlike JavaScript's {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/getTimezoneOffset `Date.prototype.getTimezoneOffset()`}, this method returns a positive value if the local time is ahead of UTC, and negative if behind UTC.*
	 *
	 * For example, for `UTC+06:00`, this returns `360`; for `UTC-05:30`, this returns `-330`.
	 *
	 * @returns The system's UTC offset in minutes, matching the sign convention used in `±HH:mm`.
	 */
	getUTCOffsetMinutes(): number {
		return -this.#date.getTimezoneOffset();
	}

	/**
	 * @instance Returns the current `Chronos` instance's timezone offset in minutes.
	 *
	 * @remarks This reflects the parsed or stored offset used internally by `Chronos` and follows sign convention: positive for timezones ahead of UTC, negative for behind.
	 *
	 * @returns The timezone offset in minutes maintaining the current timezone regardless of system having different one.
	 */
	getTimeZoneOffsetMinutes(): number {
		return extractMinutesFromUTC(this.#offset);
	}

	/** @instance Returns new `Chronos` instance in UTC time */
	toUTC(): Chronos<'UTC'> {
		const offset = this.getTimeZoneOffsetMinutes();

		const utc = new Date(this.#timestamp - offset * 60 * 1000);

		return new Chronos(utc).#withOrigin('toUTC', 'UTC+00:00', 'Greenwich Mean Time', 'UTC');
	}

	/** @instance Returns new `Chronos` instance in local time */
	toLocal(): Chronos<'System'> {
		const offset = this.getTimeZoneOffsetMinutes() - this.getUTCOffsetMinutes();

		const localTime = new Date(this.#timestamp - offset * 60 * 1000);

		return new Chronos(localTime).#withOrigin('toLocal');
	}

	/**
	 * @instance Returns the name of the current day or optional day index.
	 * @param index Optional day index (`0–6`, where `0` is `Sunday`) to override current day.
	 * @returns Name of the weekday, e.g., `'Monday'`, `'Tuesday'` etc.
	 */
	day(index?: Enumerate<7>): WeekDay {
		return DAYS[index ?? this.weekDay];
	}

	/**
	 * @instance Returns the name of the current month or optional month index.
	 * @param index Optional month index (`0–11`, where `0` is `January`) to override current month.
	 * @returns Name of the month, e.g., `'January'`, `'February'` etc.
	 */
	monthName(index?: Enumerate<12>): MonthName {
		return MONTHS[index ?? this.month];
	}

	/**
	 * @instance Serializes the current `Chronos` instance into a JSON string.
	 *
	 * @remarks Internally uses {@link Chronos.serialize} static method.
	 *
	 * @param space Adds indentation, white space, and line break characters to the return-value JSON text to make it easier to read.
	 * @returns A JSON string representing the serialized data.
	 */
	serialize(space?: Space): string;

	/**
	 * @instance Serializes another `Chronos` instance or its properties into a JSON string.
	 *
	 * @remarks Internally uses {@link Chronos.serialize} static method.
	 *
	 * @param chronos The `Chronos` instance or its {@link ChronosProperties properties} to serialize.
	 * @param space Adds indentation, white space, and line break characters to the return-value JSON text to make it easier to read.
	 * @returns A JSON string representing the serialized data.
	 */
	serialize(chronos: SerializableChronos, space?: Space): string;

	serialize(chronosOrSpace?: Space | SerializableChronos, space?: Space): string {
		if (chronosOrSpace instanceof Chronos || _hasChronosProperties(chronosOrSpace)) {
			return Chronos.serialize(chronosOrSpace, space);
		}

		return Chronos.serialize(this, chronosOrSpace);
	}

	/**
	 * @instance Deserializes a JSON string into a `Chronos` instance.
	 *
	 * @remarks
	 * - The input string must be a valid JSON representation of {@link ChronosProperties}, usually produced by {@link serialize()}.
	 * - If the input string is not valid JSON or does not contain the necessary properties, a {@link TypeError} is thrown.
	 * - Internally uses {@link Chronos.deserialize} static method.
	 *
	 * @param serialized A JSON string representing a serialized `Chronos` instance or its properties.
	 * @returns A new `Chronos` instance created from the parsed data.
	 */
	deserialize<Tz extends ChronosTimeZone = 'System'>(serialized: string): Chronos<Tz> {
		return Chronos.deserialize(serialized);
	}

	// ! ======= Static Methods ======= //

	/**
	 * @static Parses a date string with a given format (limited support only).
	 *
	 * **Supported format tokens**:
	 * - `YYYY`: Full year (e.g., 2023)
	 * - `YY`: Two-digit year (e.g., 23 for 2023, 99 for 1999)
	 * - `MM`: Month (01-12)
	 * - `M`: Month (1-12)
	 * - `DD`: Day of the month (01-31)
	 * - `D`: Day of the month (1-31)
	 * - `HH`: Hour (00-23)
	 * - `H`: Hour (0-23)
	 * - `mm`: Minute (00-59)
	 * - `m`: Minute (0-59)
	 * - `ss`: Second (00-59)
	 * - `s`: Second (0-59)
	 * - `mss`: Millisecond (000-999)
	 * - `ms`: Millisecond (0-999)
	 *
	 * @example
	 * Chronos.parse('23-12-31 15:30:45', 'YY-MM-DD HH:mm:ss');
	 * // returns `Chronos` instance with the parsed date 2023-12-31T15:30:45
	 *
	 * @param dateStr - The date string to be parsed
	 * @param format - The format of the date string. Supported tokens `YYYY`, `YY` `MM`, `M`, `DD`, `D`, `HH`, `H`, `mm`, `m`, `ss`, `s`, `mss`, `ms` are used to specify the structure.
	 * @returns A new `Chronos` instance representing the parsed date.
	 * @throws `Error` If the date string does not match the format.
	 */
	static parse(dateStr: string, format: string): Chronos {
		const tokenPatterns: Record<string, string> = {
			YYYY: '(?<YYYY>\\d{4})',
			YY: '(?<YY>\\d{2})',
			MM: '(?<MM>\\d{2})',
			M: '(?<M>\\d{1,2})',
			DD: '(?<DD>\\d{2})',
			D: '(?<D>\\d{1,2})',
			HH: '(?<HH>\\d{2})',
			H: '(?<H>\\d{1,2})',
			mm: '(?<mm>\\d{2})',
			m: '(?<m>\\d{1,2})',
			ss: '(?<ss>\\d{2})',
			s: '(?<s>\\d{1,2})',
			mss: '(?<mss>\\d{3})',
			ms: '(?<ms>\\d{1,3})',
		};

		const tokenToComponent: Record<string, keyof $DateParts> = {
			YYYY: 'year',
			YY: 'year',
			MM: 'month',
			M: 'month',
			DD: 'date',
			D: 'date',
			HH: 'hour',
			H: 'hour',
			mm: 'minute',
			m: 'minute',
			ss: 'second',
			s: 'second',
			mss: 'millisecond',
			ms: 'millisecond',
		};

		const tokenRegExp = new RegExp(
			Object.keys(tokenPatterns)
				.sort((a, b) => b.length - a.length)
				.join('|'),
			'g'
		);

		const regexStr = format
			?.trim()
			?.replace(tokenRegExp, (token) => tokenPatterns[token] ?? token)
			?.replace(/\s+/g, '\\s*');

		const match = new RegExp(`^${regexStr}\\s*$`).exec(dateStr.trim());

		if (!match?.groups) {
			throw new Error('Invalid date format!');
		}

		const parts: Partial<$DateParts> = {};

		for (const [token, value] of Object.entries(match.groups)) {
			const key = tokenToComponent[token];

			if (key) {
				let num = Number(value);

				if (token === 'YY') {
					num += num < 100 ? 2000 : 0;
				}

				parts[key] = num as NumberRange<1, 12>;
			}
		}

		return new Chronos(
			parts?.year ?? 1970,
			parts?.month ?? 1,
			parts?.date ?? 1,
			parts?.hour ?? 0,
			parts?.minute ?? 0,
			parts?.second ?? 0,
			parts?.millisecond ?? 0
		).#withOrigin('parse');
	}

	/**
	 * @static Creates a new `Chronos` instance with the provided time component(s).
	 *
	 * @param options - One or more time components to override.
	 * @returns A new `Chronos` instance with the provided time components applied.
	 *
	 * @remarks
	 * - Unspecified components are filled with the current time's (`Chronos`) respective values.
	 * - For option `month`, value should be number from `1` (January) to `12` (December).
	 * - If the `date` component is omitted and the current day is the last day of its month,
	 *   the resulting instance will also use the last day of the target month.
	 *   - _This rule does **not** apply if the `date` component is explicitly provided,
	 *     even if that value exceeds the last day of the target month._
	 *
	 * @example
	 * // Override only the year and month
	 * const c = Chronos.with({ year: 2025, month: 12 });
	 */
	static with(options: ChronosWithOptions): Chronos {
		const now = new Chronos();

		const { year, month, date, hour, minute, second, millisecond } = options ?? {};

		const nextLDoM = () => {
			return now
				.startOf('month')
				.set('year', year ?? now.year)
				.set('month', month ?? now.isoMonth).lastDateOfMonth;
		};

		return new Chronos(
			year ?? now.year,
			month ?? now.isoMonth,
			date
				? date
				: now.isLastDayOfMonth() && now.date >= nextLDoM()
					? nextLDoM()
					: now.date,
			hour ?? now.hour,
			minute ?? now.minute,
			second ?? now.second,
			millisecond ?? now.millisecond
		).#withOrigin('with');
	}

	/**
	 * @static Returns the current date-time in a specified format in local time.
	 * * Default format is `dd, mmm DD, YYYY HH:mm:ss` = `Sun, Apr 06, 2025 16:11:55`
	 * @param options - Configure format string and whether to format using utc offset.
	 * @returns Formatted date string in desired format.
	 */
	static today(options?: FormatOptions): string;

	/**
	 * @static Returns the current date-time as a new `Chronos` instance.
	 * @remarks Equivalent to calling `new Chronos()`.
	 */
	static today(instance: true): Chronos<'System'>;

	static today(options?: true | FormatOptions) {
		const now = new Chronos();

		if (options === true) {
			return now.#withOrigin('today');
		}

		const { format = 'dd, mmm DD, YYYY HH:mm:ss', useUTC = false } = options || {};

		return now.#format(format, useUTC);
	}

	/**
	 * @static Returns a new `Chronos` instance representing yesterday's date.
	 *
	 * @returns A `Chronos` instance for the previous calendar day.
	 */
	static yesterday(): Chronos {
		const today = new Date();

		const yesterday = today.setDate(today.getDate() - 1);

		return new Chronos(yesterday).#withOrigin('yesterday');
	}

	/**
	 * @static Returns a new `Chronos` instance representing tomorrow's date.
	 *
	 * @returns A `Chronos` instance for the next calendar day.
	 */
	static tomorrow(): Chronos {
		const today = new Date();

		const yesterday = today.setDate(today.getDate() + 1);

		return new Chronos(yesterday).#withOrigin('tomorrow');
	}

	/**
	 * @static Returns the number of milliseconds elapsed since midnight, January 1, 1970 Universal Coordinated Time (UTC).
	 * @returns The number of milliseconds elapsed since the Unix epoch.
	 * @remarks It internally uses {@link Date.now()}.
	 */
	static now(): number {
		return Date.now();
	}

	/**
	 * @static Creates a UTC-based `Chronos` instance.
	 * If no date is provided, it uses the current date and time.
	 *
	 * **This is the base time, meaning conversion in other timezone will consider UTC time as the base time.**
	 *
	 * @param dateLike Optional input date to base the UTC time on.
	 * If omitted, the current system date/time is used.
	 * @returns A new `Chronos` instance representing the UTC equivalent of the input.
	 */
	static utc(dateLike?: ChronosInput): Chronos<'UTC'> {
		const chronos = new Chronos(dateLike);

		const offset = chronos.getTimeZoneOffsetMinutes();

		const utc = new Date(chronos.#timestamp - offset * 60 * 1000);

		return new Chronos(utc).#withOrigin('utc', 'UTC+00:00', 'Greenwich Mean Time', 'UTC');
	}

	/**
	 * @static Formats a time-only string into a formatted time string.
	 *
	 * @param time - Time string to be formatted. Supported formats include:
	 * - `HH:mm` → e.g., `'14:50'`
	 * - `HH:mm:ss` → e.g., `'14:50:00'`
	 * - `HH:mm:ss.mss` → e.g., `'14:50:00.800'`
	 * - `HH:mm+TimeZoneOffset(HH)` → e.g., `'14:50+06'`
	 * - `HH:mm+TimeZoneOffset(HH:mm)` → e.g., `'14:50+06:00'`
	 * - `HH:mm:ss+TimeZoneOffset(HH)` → e.g., `'14:50:00+06'`
	 * - `HH:mm:ss+TimeZoneOffset(HH:mm)` → e.g., `'14:50:00+05:30'`
	 * - `HH:mm:ss.mss+TimeZoneOffset(HH)` → e.g., `'14:50:00.800+06'`
	 * - `HH:mm:ss.mss+TimeZoneOffset(HH:mm)` → e.g., `'14:50:00.800+06:30'`
	 *
	 * @remarks *Input will default to today's date and assume local timezone if no offset is provided.*
	 *
	 * @param format - Format tokens accepted by {@link formatSafe()} method ({@link TimeOnlyFormat}) for time part only.
	 *                 Default: `hh:mm:ss a` → 02:33:36 pm.
	 * @returns Formatted time string in local (System) timezone.
	 */
	static formatTimePart(time: string, format?: TimeOnlyFormat): string {
		return new Chronos(Chronos.#isoString(time)).#format(format || 'hh:mm:ss a');
	}

	/**
	 * @static Converts a time-only string into a `Chronos` instance.
	 *
	 * @param time - Time string to be converted. Supported formats include:
	 * - `HH:mm` → e.g., `'14:50'`
	 * - `HH:mm:ss` → e.g., `'14:50:00'`
	 * - `HH:mm:ss.mss` → e.g., `'14:50:00.800'`
	 * - `HH:mm+TimeZoneOffset(HH)` → e.g., `'14:50+06'`
	 * - `HH:mm+TimeZoneOffset(HH:mm)` → e.g., `'14:50+06:00'`
	 * - `HH:mm:ss+TimeZoneOffset(HH)` → e.g., `'14:50:00+06'`
	 * - `HH:mm:ss+TimeZoneOffset(HH:mm)` → e.g., `'14:50:00+05:30'`
	 * - `HH:mm:ss.mss+TimeZoneOffset(HH)` → e.g., `'14:50:00.800+06'`
	 * - `HH:mm:ss.mss+TimeZoneOffset(HH:mm)` → e.g., `'14:50:00.800+06:30'`
	 *
	 * @remarks *Input will default to today's date and assume local timezone if no offset is provided.*
	 *
	 * @returns A `Chronos` instance from the provided time string in local (System) timezone.
	 */
	static fromPlainTime(time: string): Chronos<'System'> {
		return new Chronos(Chronos.#isoString(time)).#withOrigin('fromPlainTime');
	}

	/**
	 * @static Returns ISO date strings for each occurrence of a weekday from today, spanning a relative time range.
	 *
	 * @param day - The weekday to match (e.g., `'Wednesday'`, `'Sunday'`).
	 * @param options - Relative range (e.g., 7 days, 4 weeks) and output format (local with timezone or utc).
	 * @returns Array of ISO date strings in the specified format or `Chronos` instances when format is `'chronos'`.
	 * 			Returns empty array if no matches in the time span.
	 *
	 * - Please refer to {@link https://chronos-date.vercel.app/docs/chronos/static/get-dates-for-day docs} for details.
	 *
	 * @example
	 * Chronos.getDatesForDay('Wednesday', { span: 7, unit: 'day' });
	 * //=> [ '2025-05-28T21:16:06.198+06:00', '2025-06-04T21:16:06.198+06:00' ]
	 *
	 * @example
	 * Chronos.getDatesForDay('Wednesday', {
	 *   span: 7,
	 *   unit: 'day',
	 *   format: 'utc'
	 * });
	 * //=> [ '2025-05-28T15:17:10.812Z', '2025-06-04T15:17:10.812Z' ]
	 */
	static getDatesForDay<F extends ISODateFormat | 'chronos' = 'local'>(
		day: WeekDay,
		options?: RelativeRangeOptions<F>
	): DateRangeResult<F>;

	/**
	 * @static Returns ISO date strings for each occurrence of a weekday between two fixed dates.
	 *
	 * @param day - The weekday to match (e.g., `'Monday'`, `'Friday'`).
	 * @param options - Date range (from/to, e.g. `'2025-06-30'`, ` new Date()`, `new Chronos()` etc.) and output format (local with timezone or utc).
	 * @returns Array of ISO date strings in the specified format or `Chronos` instances when format is `'chronos'`.
	 * 			Returns empty array if no matches in the range.
	 *
	 * - Please refer to {@link https://chronos-date.vercel.app/docs/chronos/static/get-dates-for-day docs} for details.
	 *
	 * @remarks
	 * - When using `Chronos` instances for `from` and/or `to`, ensure both are created in the **same time zone** to avoid mismatched boundaries.
	 * - Mixing zones may shift the interpreted start or end by several hours, which can cause the range to include or exclude incorrect weekdays.
	 *
	 * @example
	 * Chronos.getDatesForDay('Monday', {
	 *   from: '2025-05-28',
	 *   to: '2025-06-30',
	 *   format: 'local'
	 * });
	 * //=> [ '2025-01-06T...', '2025-01-13T...', ... ]
	 */
	static getDatesForDay<F extends ISODateFormat | 'chronos' = 'local'>(
		day: WeekDay,
		options?: DateRangeOptions<F>
	): DateRangeResult<F>;

	/**
	 * @static Returns ISO date strings for each occurrence of a weekday.
	 *
	 * @param day - The weekday to match (e.g., `'Wednesday'`, `'Sunday'`).
	 * @param options - Relative range (e.g., 7 days, 4 weeks) or date range (from/to) and output format.
	 * @returns Array of ISO date strings in the specified format or `Chronos` instances when format is `'chronos'`.
	 *
	 * - Please refer to {@link https://chronos-date.vercel.app/docs/chronos/static/get-dates-for-day docs} for details.
	 */
	static getDatesForDay<F extends ISODateFormat | 'chronos' = 'local'>(
		day: WeekDay,
		options?: WeekdayOptions<F>
	): DateRangeResult<F> {
		let startDate = new Chronos(),
			endDate = startDate.addWeeks(4);

		const { format = 'local', roundDate = false } = options ?? {};

		if (options) {
			if ('from' in options || 'to' in options) {
				if (options?.from) startDate = Chronos.#cast(options?.from);
				if (options?.to) endDate = Chronos.#cast(options?.to);
			} else if ('span' in options || 'unit' in options) {
				const { span = 4, unit = 'week' } = options ?? {};
				endDate = startDate.add(span, unit);
			}
		}

		if (roundDate) {
			startDate = startDate.startOf('day');
			endDate = endDate.startOf('day');
		}

		const result: unknown[] = [];

		// compute total days difference
		const step = (startDate.isBefore(endDate, 'day') ? 1 : -1) * MS_PER_DAY;
		const totalDays = Math.abs(endDate.diff(startDate, 'day'));
		const now = startDate.#timestamp;

		// move to first matching weekday
		let firstOffset = 0;
		while (
			new Date(now + firstOffset * step).getDay() !==
			DAYS.indexOf(isPascalCase(day) ? day : toPascalCase(day))
		) {
			firstOffset++;
		}

		for (let i = firstOffset; i <= totalDays; i += 7) {
			const ts = now + i * step;
			const chr = new Chronos(ts).#withOrigin(
				'clone',
				startDate.#offset,
				startDate.timeZoneName,
				startDate.timeZoneId,
				startDate.$tzTracker
			);

			const $format = format.toLowerCase<ISODateFormat | 'chronos'>();

			if ($format === 'chronos') {
				result.push(chr);
			} else {
				result.push($format === 'utc' ? chr.toISOString() : chr.toLocalISOString());
			}
		}

		return result as DateRangeResult<F>;
	}

	/**
	 * @static Returns the earliest `Chronos` instance based on the underlying universal {@link timestamp}.
	 *
	 * @remarks
	 * - All inputs are normalized to `Chronos` instances before comparison.
	 * - Comparison is always performed using each instance's **UTC timestamp**, ensuring a consistent and timezone-agnostic result.
	 * - When exactly two values are provided, the first value becomes the initial candidate; if the second value represents an earlier moment in time, it replaces the candidate.
	 * - The returned value is **not** one of the input objects. A new immutable `Chronos` instance is always created.
	 * 	 Its internal timezone, offset, name, and tracking information are cloned from the winning input instance.
	 *
	 * @param dates A list of Chronos-compatible inputs (`string`, `number`, `Date` or `Chronos`).
	 * @returns A new `Chronos` instance representing the earliest moment.
	 */
	static min(...dates: ChronosInput[]): Chronos<ChronosTimeZone> {
		let winner = Chronos.#cast(dates[0]);

		for (const d of dates) {
			const c = Chronos.#cast(d);

			if (c.getTimeStamp() < winner.getTimeStamp()) {
				winner = c;
			}
		}

		return winner.#cloneStates(winner, winner.#ORIGIN !== 'root' ? winner.#ORIGIN : 'min');
	}

	/**
	 * @static Returns the latest `Chronos` instance based on the underlying universal {@link timestamp}.
	 *
	 * @remarks
	 * - All inputs are normalized to `Chronos` instances before comparison.
	 * - Comparison is always performed using each instance's **UTC timestamp**, ensuring a consistent and timezone-agnostic result.
	 * - When exactly two values are provided, the first value becomes the initial candidate; if the second value represents a later moment in time, it replaces the candidate.
	 * - The returned value is **not** one of the input objects. A new immutable `Chronos` instance is always created.
	 * 	 Its internal timezone, offset, name, and tracking information are cloned from the winning input instance.
	 *
	 * @param dates A list of Chronos-compatible inputs (`string`, `number`, `Date` or `Chronos`).
	 * @returns A new `Chronos` instance representing the latest moment.
	 */
	static max(...dates: ChronosInput[]): Chronos<ChronosTimeZone> {
		let winner = Chronos.#cast(dates[0]);

		for (const d of dates) {
			const c = Chronos.#cast(d);

			if (c.getTimeStamp() > winner.getTimeStamp()) {
				winner = c;
			}
		}

		return winner.#cloneStates(winner, winner.#ORIGIN !== 'root' ? winner.#ORIGIN : 'max');
	}

	/**
	 * @static Restricts a date to a specified range based on the underlying universal {@link timestamp}.
	 *
	 * @remarks
	 * - All inputs are normalized to `Chronos` instances before comparison.
	 * - Comparison is always performed using each instance's **UTC timestamp**, ensuring a consistent and timezone-agnostic result.
	 * - If `value` represents a moment earlier than `min`, the result will be equal to `min`.
	 * - If `value` represents a moment later than `max`, the result will be equal to `max`.
	 * - If `value` falls within the range, it is returned as a new `Chronos` instance.
	 * - Internally equivalent to: `Chronos.min(Chronos.max(value, min), max)`.
	 * - The returned value is **not** one of the input objects. A new immutable `Chronos` instance is always created.
	 * 	 Its internal timezone, offset, name, and tracking information are cloned from the winning input instance.
	 *
	 * @param value The date to clamp.
	 * @param min The lower bound of the allowed range.
	 * @param max The upper bound of the allowed range.
	 * @returns A new `Chronos` instance representing the clamped moment.
	 *
	 * @example
	 * Chronos.clamp('2025-06-15', '2025-06-01', '2025-06-30');
	 * //=> 2025-06-15
	 *
	 * @example
	 * Chronos.clamp('2025-05-15', '2025-06-01', '2025-06-30');
	 * //=> 2025-06-01
	 *
	 * @example
	 * Chronos.clamp('2025-07-15', '2025-06-01', '2025-06-30');
	 * //=> 2025-06-30
	 */
	static clamp(
		value: ChronosInput,
		min: ChronosInput,
		max: ChronosInput
	): Chronos<ChronosTimeZone> {
		const winner = Chronos.min(Chronos.max(value, min), max);
		const origin = winner.#ORIGIN;

		return winner.#cloneStates(
			winner,
			origin !== 'root' && origin !== 'min' && origin !== 'max' ? origin : 'clamp'
		);
	}

	/**
	 * @static Checks if the year in the date string or year (from 0 - 9999) is a leap year.
	 * - A year is a leap year if it is divisible by 4, but not divisible by 100, unless it is also divisible by 400.
	 * - For example, 2000 and 2400 are leap years, but 1900 and 2100 are not.
	 *
	 * @remarks
	 * - This method accepts different types of date inputs and extracts the year to check if it's a leap year.
	 * - If the provided date is a `number`, it will be treated as a year (must be a valid year from 0 to 9999).
	 * - If the year is out of this range (negative or larger than 9999), it will be treated as a Unix timestamp.
	 * - If the provided date is a string or a `Date` object, it will be parsed and the year will be extracted.
	 * - If a `Chronos` instance is passed, the year will be directly accessed from the instance.
	 *
	 * @param date - A `number` (year or Unix timestamp), `string`, `Date`, or `Chronos` instance representing a date.
	 * @returns `true` if the year is a leap year, `false` otherwise.
	 */
	static isLeapYear(date: ChronosInput): boolean {
		let year: number;

		if (isNumber(date)) {
			if (date > 0 && date <= 9999) {
				year = date;
			} else {
				year = new Date(date).getFullYear();
			}
		} else {
			year = Chronos.#cast(date).year;
		}

		return isLeapYear(year);
	}

	/**
	 * @static Checks if the given value is a valid `Date` object.
	 * - A value is considered valid if it is an instance of the built-in `Date` class.
	 * - This does not check whether the date itself is valid (e.g., `new Date('invalid')`).
	 * @param value - The value to test.
	 * @returns `true` if the value is a valid `Date` object, otherwise `false`.
	 */
	static isValidDate(value: unknown): value is Date {
		return value instanceof Date;
	}

	/**
	 * @static Checks if the given value is a valid date string.
	 * - A value is considered a valid date string if it is a string and can be parsed by `Date.parse()`.
	 * - This uses the native JavaScript date parser internally.
	 * @param value - The value to test.
	 * @returns `true` if the value is a valid date string, otherwise `false`.
	 */
	static isDateString(value: unknown): value is string {
		return isDateString(value);
	}

	/**
	 * @static Checks if the given value is an instance of `Chronos`.
	 * - Useful for verifying `Chronos` objects in type guards or validations.
	 * @param value - The value to test.
	 * @returns `true` if the value is an instance of `Chronos`, otherwise `false`.
	 */
	static isValidChronos(value: unknown): value is Chronos<ChronosTimeZone> {
		return value instanceof Chronos;
	}

	/**
	 * @static Checks if the given value has the necessary properties to be reconstructed into a `Chronos` instance.
	 * - Can be used for validating objects that may represent serialized `Chronos` data.
	 * @param value - The value to check.
	 * @returns `true` if the value has the required properties for reconstruction, otherwise `false`.
	 */
	static isReconstructable(value: unknown): value is ChronosProperties {
		return _hasChronosProperties(value);
	}

	/**
	 * @static Reconstructs a `Chronos` instance from an object containing the necessary properties.
	 * - The input object must have the properties defined in {@link ChronosProperties} interface.
	 * - If the input is not reconstructable, an error is thrown.
	 *
	 * @param value - An object containing the properties required to reconstruct a `Chronos` instance.
	 * @returns A new `Chronos` instance created from the provided properties.
	 * @throws `TypeError` if the input value does not have the necessary properties for reconstruction.
	 */
	static reconstruct(value: ChronosProperties): Chronos<ChronosTimeZone> {
		if (!_hasChronosProperties(value)) {
			throw new TypeError('Invalid input for reconstruction!');
		}

		const { native, origin, utcOffset, timeZoneName, timeZoneId, $tzTracker } = value;

		const offsetMins = extractMinutesFromUTC(utcOffset);

		const chr = new Chronos(native);

		const diffMins = chr.getTimeZoneOffsetMinutes() - offsetMins;

		const target = chr.utcOffset === utcOffset ? chr : chr.add(-diffMins, 'minute');

		return target.#withOrigin(
			origin as ChronosMethods,
			utcOffset,
			timeZoneName,
			timeZoneId,
			$tzTracker
		);
	}

	/**
	 * @static Serializes a `Chronos` instance or its properties into a JSON string.
	 * @param chronos The `Chronos` instance or its  {@link ChronosProperties properties} to serialize.
	 * @param space Adds indentation, white space, and line break characters to the return-value JSON text to make it easier to read.
	 * @returns A JSON string representing the serialized data.
	 */
	static serialize(chronos: SerializableChronos, space?: Space): string {
		const _errMsg = 'Invalid input for serialization!';

		if (!(chronos instanceof Chronos || _hasChronosProperties(chronos))) {
			throw new TypeError(_errMsg);
		}

		try {
			return JSON.stringify({ ...chronos }, null, space);
		} catch {
			throw new TypeError(_errMsg);
		}
	}

	/**
	 * @static Deserializes a JSON string into a `Chronos` instance.
	 *
	 * @remarks
	 * - The input string must be a valid JSON representation of {@link ChronosProperties}, usually produced by {@link serialize()}.
	 * - If the input string is not valid JSON or does not contain the necessary properties, a {@link TypeError} is thrown.
	 *
	 * @param serialized A JSON string representing a serialized `Chronos` instance or its properties.
	 * @returns A new `Chronos` instance created from the parsed data.
	 */
	static deserialize<Tz extends ChronosTimeZone = 'System'>(serialized: string): Chronos<Tz> {
		try {
			const parsed = JSON.parse(serialized);

			return Chronos.reconstruct(parsed);
		} catch {
			throw new TypeError('Invalid input for deserialization!');
		}
	}

	/**
	 * @static Injects a plugin into the `Chronos` system.
	 * @param plugin The plugin to inject.
	 *
	 * @remarks
	 * - Using this (`use`) method in `React` projects may trigger *linter error* like `"React Hooks must be called in a React function component or a custom React Hook function."`
	 * - To prevent this incorrect *linter error* in `React` projects, prefer using {@link register} method (alias `use` method).
	 *
	 * - **NOTE:** *Once a plugin is injected, all the registered methods for that plugin will be available for the whole project.*
	 * - See {@link https://chronos-date.vercel.app/docs/plugins#-official-plugins full list of plugins and the methods they register}.
	 */
	static use(plugin: ChronosPlugin): void {
		if (!Chronos.#plugins.has(plugin)) {
			Chronos.#plugins.add(plugin);
			plugin(Chronos);
		}
	}

	/**
	 * @static Registers a plugin into the `Chronos` system.
	 * @param plugin The plugin to register.
	 *
	 * @remarks
	 * - This is just an alias for {@link use} method.
	 * - Using {@link use} method in `React` projects may trigger *linter error* like `"React Hooks must be called in a React function component or a custom React Hook function."`
	 * - To prevent this incorrect *linter error* in `React` projects, prefer using this (`register`) method over {@link use} method.
	 *
	 * - **NOTE:** *Once a plugin is injected, all the registered methods for that plugin will be available for the whole project.*
	 * - See {@link https://chronos-date.vercel.app/docs/plugins#-official-plugins full list of plugins and the methods they register}.
	 */
	static register(plugin: ChronosPlugin): void {
		Chronos.use(plugin);
	}

	/** @private Ensures the input is a `Chronos` instance, creating one if necessary. */
	static #cast(date: ChronosInput): Chronos<ChronosTimeZone> {
		return date instanceof Chronos ? date : new Chronos(date);
	}

	/** @private Converts a time string to standard ISO date-time string */
	static #isoString(time: string): string {
		return `${new Chronos().#format('YYYY-MM-DD')}T${_normalizeOffset(time)}`;
	}
}
