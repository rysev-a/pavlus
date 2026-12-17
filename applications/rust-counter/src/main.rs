mod app;
mod tcp;
#[cfg(feature = "web")]
mod web;

use app::{Effect, Message, app};
use std::io;
use tokio::{net::TcpListener, sync::watch};

// A store and a change feed in one. Each dispatch runs to completion under
// the store lock. Network writes happen afterwards, on the caller's socket.
type Store = watch::Sender<i32>;

fn dispatch(store: &Store, message: Message) -> Result<i32, &'static str> {
    let mut reply = Err("missing reply");
    store.send_if_modified(|count| {
        let before = *count;
        for effect in app(message, before) {
            match effect {
                Effect::StoreSet(next) => *count = next,
                Effect::Reply(value) => reply = Ok(value),
                Effect::Reject(reason) => reply = Err(reason),
            }
        }
        *count != before
    });
    reply
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> io::Result<()> {
    let store = Store::new(0);
    let tcp = TcpListener::bind("127.0.0.1:5203").await?;
    println!("TCP  {}", tcp.local_addr()?);
    #[cfg(feature = "web")]
    {
        let http = TcpListener::bind("127.0.0.1:5202").await?;
        println!("Web  http://{}/", http.local_addr()?);
        tokio::try_join!(tcp::serve(tcp, store.clone()), web::serve(http, store))?;
        Ok(())
    }
    #[cfg(not(feature = "web"))]
    tcp::serve(tcp, store).await
}
