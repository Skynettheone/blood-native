namespace native

pub fn Runtime.record_step<S: std.Storable, Msg: std.Clone + std.Storable>(
    mut r: Runtime<S, Msg>,
    input: [u8],
    draw: fn(S, mut View<Msg>) -> (),
    on: fn(mut S, move Msg, mut Cmds<Msg>) -> (),
) {
    let starting = !r.view.capturing
    let before = r.capture.cursor
    r.step(input, draw, on)
    if before == r.capture.cursor && !starting { return }
    let trace = r.capture.trace(TraceGoal { path: "TRACE_PATH", text: "", platform: r.env.platform })
    r.out.word(OP_CALL)
    r.out.word(0)
    r.out.str("files")
    r.out.str("write")
    let args: Vec<str> = ["plasma-debug-trace.json", trace]
    r.out.str(std.json.encode(args))
}
