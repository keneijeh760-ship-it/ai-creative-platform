/** The film on the home page, read from the project that the assistant made. The request was "make this good". */
export interface Piece {
  /** Which take of the recording it shows. */
  source: number;
  /** Seconds into the recording. */
  from: number;
  length: number;
  /** Seconds into the finished film. */
  at: number;
}
const clips: Piece[] = [{"source": 0, "from": 0, "length": 1.7, "at": 0}, {"source": 0, "from": 2.53, "length": 1.6, "at": 1.7}, {"source": 0, "from": 5, "length": 1.4, "at": 3.3}, {"source": 1, "from": 8.4, "length": 4.43, "at": 4.7}, {"source": 1, "from": 14.43, "length": 2.33, "at": 9.13}, {"source": 2, "from": 18.9, "length": 1.07, "at": 11.47}, {"source": 2, "from": 21.63, "length": 1.43, "at": 12.53}, {"source": 2, "from": 24.17, "length": 2.53, "at": 13.97}, {"source": 2, "from": 27.73, "length": 1.23, "at": 16.5}, {"source": 3, "from": 30.87, "length": 5.77, "at": 17.73}, {"source": 4, "from": 38.07, "length": 4.07, "at": 23.5}, {"source": 4, "from": 43.7, "length": 3.23, "at": 27.57}, {"source": 4, "from": 47.7, "length": 0.17, "at": 30.8}];

export const edit = {
  rawSeconds: 47.75,
  seconds: 30.97,
  clips,
  captions: [[0, 1.7, "You wrote the script."], [1.7, 0.99, "You set up the"], [2.69, 0.61, "camera."], [3.3, 1.03, "You clipped on the"], [4.33, 0.37, "mic."], [4.7, 1.07, "And you told the"], [5.77, 0.85, "whole story,"], [6.62, 1.07, "again and again,"], [7.69, 1.44, "until it sounded right."], [9.13, 1.34, "Then comes the part"], [10.47, 0.99, "Nobody Films."], [11.47, 1.07, "The editing."], [12.53, 1.43, "So hand it over."], [13.97, 1.19, "Drop your clips in"], [15.15, 1.35, "and type three words."], [16.5, 1.23, "Make this good."], [17.73, 1.27, "It cuts the silence."], [19.0, 1.43, "It writes the captions."], [20.43, 1.22, "It picks the title,"], [21.65, 0.9, "the movement,"], [22.55, 0.95, "and the music."], [23.5, 1.15, "And it all lands"], [24.65, 1.03, "on a timeline,"], [25.68, 1.15, "so the last word"], [26.82, 0.74, "is yours."], [27.57, 1.3, "You make the video."], [28.87, 1.3, "The first cut makes"], [30.18, 0.62, "itself."]] as [number, number, string][],
  title: { at: 0, length: 2.8, words: "The Editing Nobody Films" },
  music: 'New Shoes',
  /** How loud the voice is, from 0 to 1, in equal steps through the recording. */
  loudness: [0.0, 0.17, 0.57, 0.98, 0.67, 0.99, 0.88, 0.32, 0.0, 0.0, 0.0, 0.0, 0.0, 0.34, 0.99, 0.97, 0.44, 0.79, 0.68, 0.21, 0.0, 0.0, 0.0, 0.0, 0.0, 0.29, 0.64, 0.98, 0.93, 0.91, 0.13, 0.03, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.01, 0.68, 0.98, 0.81, 0.76, 0.47, 0.47, 0.27, 0.51, 0.68, 0.49, 0.46, 0.9, 0.07, 0.01, 0.5, 0.97, 0.61, 0.93, 0.37, 0.96, 0.12, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.99, 0.9, 0.98, 0.39, 0.97, 0.96, 0.74, 0.69, 0.31, 0.01, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.55, 0.97, 1.0, 0.51, 0.03, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.4, 0.94, 0.92, 0.56, 0.75, 0.41, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.01, 0.99, 0.59, 0.97, 0.55, 0.18, 0.61, 1.0, 0.39, 0.67, 0.66, 0.22, 0.01, 0.0, 0.0, 0.0, 0.0, 0.0, 0.01, 0.92, 0.87, 0.76, 0.97, 0.13, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.85, 0.93, 0.99, 0.53, 0.99, 0.24, 0.18, 0.0, 0.79, 0.98, 0.6, 0.91, 0.44, 0.11, 0.01, 0.97, 0.94, 0.56, 0.54, 0.97, 0.7, 0.47, 0.55, 0.44, 0.37, 0.44, 0.41, 0.2, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.77, 0.98, 0.8, 0.6, 0.57, 0.38, 0.72, 0.18, 0.02, 0.12, 0.98, 0.69, 0.72, 0.43, 0.52, 0.24, 0.53, 0.07, 0.21, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.84, 0.96, 0.87, 0.97, 0.41, 0.01, 0.99, 0.99, 0.37, 0.97, 0.68, 0.44, 0.98, 0.51, 0.04, 0.0, 0.0, 0.0, 0.0, 0.0],
};
