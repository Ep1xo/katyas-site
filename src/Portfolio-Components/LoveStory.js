import React from "react";

const LoveStory = () => {

  return (
    <div className="photos-flex-4">
      <div className="all-photos">
        <img src={`${process.env.PUBLIC_URL}/images/all/Couple_1.jpg`} alt="Приклад фотосесії Love story"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Couple_2.jpg`} alt="Приклад фотосесії Love story"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Couple_3.jpg`} alt="Приклад фотосесії Love story"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Couple_4.jpg`} alt="Приклад фотосесії Love story"/>
      </div>
    </div>
  )  
}

export default LoveStory;