// The whole application. No network, runtime, clock or mutable state.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Message {
    Get,
    Add(i32),
    Reset,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Effect {
    StoreSet(i32),
    Reply(i32),
    Reject(&'static str),
}

pub fn app(message: Message, count: i32) -> Vec<Effect> {
    use Effect::*;
    use Message::*;

    let next = match message {
        Get => return vec![Reply(count)],
        Reset => 0,
        Add(delta) => match count.checked_add(delta) {
            Some(value) => value,
            None => return vec![Reject("counter overflow")],
        },
    };

    vec![StoreSet(next), Reply(next)]
}

#[cfg(test)]
mod tests {
    use super::{Effect::*, Message::*, app};

    #[test]
    fn decisions_are_plain_values() {
        assert_eq!(app(Get, 7), [Reply(7)]);
        assert_eq!(app(Add(5), 7), [StoreSet(12), Reply(12)]);
        assert_eq!(app(Reset, 7), [StoreSet(0), Reply(0)]);
        assert_eq!(app(Add(-1), i32::MIN), [Reject("counter overflow")]);
    }
}
