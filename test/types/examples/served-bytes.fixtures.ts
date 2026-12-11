/**
 * The SQL bound of each program the README serves (served-bytes.test.ts): its bytes at most, by
 * `<login>.<role>.<member>`, measured at the landing that set it (lane F-SLICE, 2026-12-11). A bound only ever goes
 * down: a landing that shrinks a program's SQL lowers its bound in the same commit.
 */
interface ServedBound {
	readonly program: string
	readonly bytes: number
}

/** The bounds, one per program the README serves. */
export const servedBoundsItems: ReadonlyArray<ServedBound> = [
	{ program: "auth.gate.signIn", bytes: 2589 },
	{ program: "billing.cashier.invoice", bytes: 195 },
	{ program: "billing.cashier.pay", bytes: 2429 },
	{ program: "books.bookkeeper.record", bytes: 12935 },
	{ program: "drive.drive_reader.folderSizes", bytes: 1067 },
	{ program: "metering.meter.charge", bytes: 12624 },
	{ program: "rooms.front_desk.book", bytes: 2660 },
	{ program: "school.registrar.myCourses", bytes: 425 },
	{ program: "shop.clerk.cancel", bytes: 2075 },
	{ program: "shop.clerk.liveOrders", bytes: 391 },
	{ program: "shop.clerk.setQuantity", bytes: 2514 },
	{ program: "tracker.teammate.closeTask", bytes: 9148 },
	{ program: "tracker.teammate.openTasks", bytes: 2072 },
	{ program: "usage_api.analyst.callLog", bytes: 5695 },
	{ program: "usage_api.analyst.spendByModel", bytes: 505 },
	{ program: "usage_api.analyst.topModels", bytes: 1881 },
	{ program: "web.member.feed", bytes: 535 },
	{ program: "web.member.write", bytes: 18130 }
]
