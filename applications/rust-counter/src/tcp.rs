use crate::{Message, Store, dispatch};
use std::{io, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    net::{TcpListener, TcpStream},
    time::timeout,
};

fn parse(line: &str) -> Result<Message, &'static str> {
    match line {
        "GET" => Ok(Message::Get),
        "RESET" => Ok(Message::Reset),
        _ => line
            .strip_prefix("ADD ")
            .and_then(|n| n.parse().ok())
            .map(Message::Add)
            .ok_or("expected GET, ADD <i32> or RESET"),
    }
}

async fn session(socket: TcpStream, store: Store) -> io::Result<()> {
    let (reader, mut writer) = socket.into_split();
    let mut reader = BufReader::new(reader);
    let mut line = Vec::new();
    let limit = Duration::from_secs(60);
    loop {
        // TCP can split one command or deliver many in the same read.
        // Cap the bytes consumed even if a client never sends a newline.
        line.clear();
        let mut frame = (&mut reader).take(64);
        timeout(limit, frame.read_until(b'\n', &mut line)).await??;
        if !line.ends_with(b"\n") {
            return Ok(());
        }
        let result = std::str::from_utf8(&line)
            .map_err(|_| "invalid UTF-8")
            .and_then(|s| parse(s.trim_end()))
            .and_then(|message| dispatch(&store, message));
        let reply = match result {
            Ok(value) => format!("OK {value}\n"),
            Err(reason) => format!("ERR {reason}\n"),
        };
        timeout(limit, writer.write_all(reply.as_bytes())).await??;
    }
}

pub async fn serve(listener: TcpListener, store: Store) -> io::Result<()> {
    loop {
        let (socket, _) = listener.accept().await?;
        tokio::spawn(session(socket, store.clone()));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn exchange(addr: std::net::SocketAddr, bytes: &[u8]) -> String {
        let mut socket = TcpStream::connect(addr).await.unwrap();
        socket.write_all(bytes).await.unwrap();
        socket.shutdown().await.unwrap();
        let mut reply = String::new();
        socket.read_to_string(&mut reply).await.unwrap();
        reply
    }

    #[tokio::test]
    async fn replies_are_ordered_and_only_committed_changes_wake_subscribers() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let store = Store::new(0);
        let mut changes = store.subscribe();
        tokio::spawn(serve(listener, store));
        assert_eq!(
            exchange(addr, b"ADD 7\r\nGET\nADD -2\n").await,
            "OK 7\nOK 7\nOK 5\n"
        );
        assert_eq!(*changes.borrow_and_update(), 5);
        assert_eq!(
            exchange(addr, b"ADD 2147483647\nBAD\nGET\nADD 9").await,
            "ERR counter overflow\nERR expected GET, ADD <i32> or RESET\nOK 5\n"
        );
        assert!(!changes.has_changed().unwrap());
        assert_eq!(exchange(addr, &[b'0'; 64]).await, "");
        assert_eq!(exchange(addr, b"RESET\nGET\n").await, "OK 0\nOK 0\n");
    }

    #[tokio::test]
    async fn concurrent_adds_never_lose_a_write() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(serve(listener, Store::new(0)));
        let mut tasks = tokio::task::JoinSet::new();
        for _ in 0..32 {
            tasks.spawn(exchange(addr, b"ADD 1\n"));
        }
        let mut replies = Vec::new();
        while let Some(task) = tasks.join_next().await {
            replies.push(task.unwrap());
        }
        replies.sort();
        let mut expected: Vec<_> = (1..=32).map(|n| format!("OK {n}\n")).collect();
        expected.sort();
        assert_eq!(replies, expected);
        assert_eq!(exchange(addr, b"GET\n").await, "OK 32\n");
    }
}
