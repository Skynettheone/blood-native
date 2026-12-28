
priv fn recorded_draw(s: app.State, mut v: native.View<app.Msg>) {
    v.record_interactions()
    app.draw(s, mut v)
}
