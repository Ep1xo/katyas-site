import React from "react";

const Pregnant = () => {

  return (
    <div className="photos-flex">
      <div className="all-photos">
        <img src={`${process.env.PUBLIC_URL}/images/all/Kat_Sis_1.jpg`} alt="Приклад фотосесії вагітності"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Kat_Sis_2.jpg`} alt="Приклад фотосесії вагітності"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Kat_Sis_3.jpg`} alt="Приклад фотосесії вагітності"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Kat_Sis_4.jpg`} alt="Приклад фотосесії вагітності"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Kat_Sis_5.jpg`} alt="Приклад фотосесії вагітності"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Kat_Sis_6.jpg`} alt="Приклад фотосесії вагітності"/>
      </div>
    </div>
  )  
}

export default Pregnant;