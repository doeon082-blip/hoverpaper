// 윈도우 배포판에서 검은 콘솔 창이 같이 뜨지 않게 한다.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    hoverpaper_lib::run()
}
